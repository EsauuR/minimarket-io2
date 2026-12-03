const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

// DB_PATH permite usar otra base (p. ej. una copia para pruebas)
const db = new Database(process.env.DB_PATH || path.join(DATA_DIR, 'minimarket.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

/**
 * Esquema
 *  productos: costo_unitario -> c (compra); precio_venta se usa en ventas/decisiones.
 *  tickets: un carrito = un cliente atendido en caja, para λ.
 *  ventas: líneas del ticket con precio y costo unitarios guardados al vender.
 *  pedidos: pedidos a proveedores (pendiente → recibido; al recibir se suma al stock)
 *  config_caja:
 *    num_cajas            -> s   (servidores)
 *    tiempo_atencion_min  -> 1/μ (minutos por cliente)
 *    capacidad_maxima     -> K   (opcional, NULL = capacidad infinita)
 */
function crearTablas() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS productos (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre              TEXT    NOT NULL,
      categoria           TEXT    NOT NULL,
      stock_actual        INTEGER NOT NULL DEFAULT 0 CHECK (stock_actual >= 0),
      costo_unitario      REAL    NOT NULL CHECK (costo_unitario > 0),
      precio_venta        REAL    NOT NULL CHECK (precio_venta >= costo_unitario),
      costo_pedido        REAL    NOT NULL CHECK (costo_pedido >= 0),
      porcentaje_mantener REAL    NOT NULL CHECK (porcentaje_mantener >= 0),
      tiempo_entrega_dias REAL    NOT NULL CHECK (tiempo_entrega_dias >= 0),
      demanda_anual       REAL    NOT NULL CHECK (demanda_anual >= 0)
    );

    CREATE TABLE IF NOT EXISTS inventario_lotes (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      producto_id      INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
      cantidad_inicial INTEGER NOT NULL CHECK (cantidad_inicial > 0),
      cantidad_actual  INTEGER NOT NULL CHECK (cantidad_actual >= 0),
      fecha_ingreso    TEXT    NOT NULL,
      fecha_caducidad  TEXT,
      origen           TEXT    NOT NULL DEFAULT 'manual'
    );
    CREATE INDEX IF NOT EXISTS idx_lotes_producto ON inventario_lotes(producto_id, fecha_caducidad);

    CREATE TABLE IF NOT EXISTS tickets (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha_hora TEXT    NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ventas (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id   INTEGER REFERENCES tickets(id) ON DELETE CASCADE,
      producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
      cantidad    INTEGER NOT NULL CHECK (cantidad > 0),
      precio_unitario REAL,
      costo_unitario REAL,
      fecha_hora  TEXT    NOT NULL  -- 'YYYY-MM-DD HH:MM:SS' hora local
    );
    CREATE INDEX IF NOT EXISTS idx_ventas_fecha ON ventas(fecha_hora);
    CREATE INDEX IF NOT EXISTS idx_ventas_producto ON ventas(producto_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_fecha ON tickets(fecha_hora);

    CREATE TABLE IF NOT EXISTS venta_lotes (
      venta_id INTEGER NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
      lote_id  INTEGER NOT NULL REFERENCES inventario_lotes(id) ON DELETE CASCADE,
      cantidad INTEGER NOT NULL CHECK (cantidad > 0),
      PRIMARY KEY (venta_id, lote_id)
    );

    CREATE TABLE IF NOT EXISTS mermas (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      lote_id    INTEGER NOT NULL REFERENCES inventario_lotes(id) ON DELETE CASCADE,
      cantidad   INTEGER NOT NULL CHECK (cantidad > 0),
      fecha_hora TEXT    NOT NULL,
      motivo     TEXT    NOT NULL DEFAULT 'Producto vencido'
    );

    CREATE TABLE IF NOT EXISTS pedidos (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      producto_id    INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
      cantidad       INTEGER NOT NULL CHECK (cantidad > 0),
      proveedor      TEXT,
      fecha_pedido   TEXT    NOT NULL,  -- 'YYYY-MM-DD HH:MM:SS'
      fecha_estimada TEXT    NOT NULL,  -- 'YYYY-MM-DD' (hoy + tiempo de entrega L)
      estado         TEXT    NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'recibido')),
      fecha_recibido TEXT               -- 'YYYY-MM-DD HH:MM:SS'
    );
    CREATE INDEX IF NOT EXISTS idx_pedidos_estado ON pedidos(estado);
    CREATE INDEX IF NOT EXISTS idx_pedidos_producto ON pedidos(producto_id);

    CREATE TABLE IF NOT EXISTS config_caja (
      id                        INTEGER PRIMARY KEY AUTOINCREMENT,
      num_cajas                 INTEGER NOT NULL CHECK (num_cajas >= 1),
      tiempo_atencion_min       REAL    NOT NULL CHECK (tiempo_atencion_min > 0),
      capacidad_maxima          INTEGER CHECK (capacidad_maxima IS NULL OR capacidad_maxima >= 1),
      costo_cajero_hora         REAL    NOT NULL CHECK (costo_cajero_hora >= 0),
      costo_espera_cliente_hora REAL    NOT NULL CHECK (costo_espera_cliente_hora >= 0)
    );

    -- Usuarios del sistema. La contraseña se guarda como hash scrypt con sal aleatoria.
    CREATE TABLE IF NOT EXISTS usuarios (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario    TEXT    NOT NULL UNIQUE COLLATE NOCASE,
      nombre     TEXT    NOT NULL,
      clave_hash TEXT    NOT NULL,       -- 'scrypt$<sal hex>$<hash hex>'
      creado_en  TEXT    NOT NULL
    );

    -- Sesiones activas. Se guarda el SHA-256 del token, nunca el token en claro.
    CREATE TABLE IF NOT EXISTS sesiones (
      token_hash TEXT    PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      expira     INTEGER NOT NULL        -- epoch en milisegundos
    );
  `);

  db.transaction(() => {
    const columnasProductos = db.prepare('PRAGMA table_info(productos)').all();
    if (!columnasProductos.some((columna) => columna.name === 'precio_venta')) {
      db.exec('ALTER TABLE productos ADD COLUMN precio_venta REAL');
    }
    db.exec('UPDATE productos SET precio_venta = costo_unitario WHERE precio_venta IS NULL');

    const columnasVentas = db.prepare('PRAGMA table_info(ventas)').all();
    if (!columnasVentas.some((columna) => columna.name === 'precio_unitario')) {
      db.exec('ALTER TABLE ventas ADD COLUMN precio_unitario REAL');
    }
    if (!columnasVentas.some((columna) => columna.name === 'costo_unitario')) {
      db.exec('ALTER TABLE ventas ADD COLUMN costo_unitario REAL');
    }
    if (!columnasVentas.some((columna) => columna.name === 'ticket_id')) {
      db.exec('ALTER TABLE ventas ADD COLUMN ticket_id INTEGER REFERENCES tickets(id) ON DELETE CASCADE');
    }
    db.exec(`
      UPDATE ventas
      SET costo_unitario = COALESCE(costo_unitario, (SELECT costo_unitario FROM productos WHERE productos.id = ventas.producto_id))
      WHERE costo_unitario IS NULL`);
    db.exec('CREATE INDEX IF NOT EXISTS idx_ventas_ticket ON ventas(ticket_id)');

    const crearTicket = db.prepare('INSERT INTO tickets (fecha_hora) VALUES (?)');
    const asignarTicket = db.prepare('UPDATE ventas SET ticket_id = ? WHERE id = ?');
    db.prepare('SELECT id, fecha_hora FROM ventas WHERE ticket_id IS NULL ORDER BY id').all()
      .forEach((venta) => {
        const ticketId = crearTicket.run(venta.fecha_hora).lastInsertRowid;
        asignarTicket.run(ticketId, venta.id);
      });

    db.exec(`
      INSERT INTO inventario_lotes (producto_id, cantidad_inicial, cantidad_actual, fecha_ingreso, fecha_caducidad, origen)
      SELECT p.id, p.stock_actual, p.stock_actual, date('now', 'localtime'), NULL, 'migracion'
      FROM productos p
      WHERE p.stock_actual > 0
        AND NOT EXISTS (SELECT 1 FROM inventario_lotes l WHERE l.producto_id = p.id)
    `);
  })();
}

const columnas = (tabla) => db.prepare(`PRAGMA table_info(${tabla})`).all().map((c) => c.name);

/** Ventas que se quedaron sin productos (p. ej. al eliminar un producto) se borran. */
function borrarVentasVacias() {
  return db.prepare('DELETE FROM tickets WHERE id NOT IN (SELECT DISTINCT ticket_id FROM ventas)').run().changes;
}

module.exports = { db, crearTablas, borrarVentasVacias };
