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
 *  productos:
 *    costo_unitario       -> c   (Bs por unidad)
 *    costo_pedido         -> K   (Bs por pedido)
 *    porcentaje_mantener  -> i   (% anual del costo unitario; H = i/100 * c)
 *    tiempo_entrega_dias  -> L   (días)
 *    demanda_anual        -> d   (unidades por año)
 *    precio_venta         -> precio al que se vende al público (Bs por unidad)
 *  ventas: una fila por venta (= un carrito = un cliente atendido en caja, para λ)
 *  venta_items: productos de cada venta, con el precio y el costo del momento de la venta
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
      costo_pedido        REAL    NOT NULL CHECK (costo_pedido >= 0),
      porcentaje_mantener REAL    NOT NULL CHECK (porcentaje_mantener >= 0),
      tiempo_entrega_dias REAL    NOT NULL CHECK (tiempo_entrega_dias >= 0),
      demanda_anual       REAL    NOT NULL CHECK (demanda_anual >= 0),
      precio_venta        REAL    NOT NULL CHECK (precio_venta > 0)
    );
  `);
  migrarProductos();
  migrarVentas();
  db.exec(`
    CREATE TABLE IF NOT EXISTS ventas (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha_hora  TEXT    NOT NULL  -- 'YYYY-MM-DD HH:MM:SS' hora local
    );
    CREATE INDEX IF NOT EXISTS idx_ventas_fecha ON ventas(fecha_hora);

    CREATE TABLE IF NOT EXISTS venta_items (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      venta_id        INTEGER NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
      producto_id     INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
      cantidad        INTEGER NOT NULL CHECK (cantidad > 0),
      precio_unitario REAL    NOT NULL CHECK (precio_unitario >= 0),  -- precio de venta cobrado
      costo_unitario  REAL    NOT NULL CHECK (costo_unitario >= 0)    -- costo c en ese momento
    );
    CREATE INDEX IF NOT EXISTS idx_items_venta ON venta_items(venta_id);
    CREATE INDEX IF NOT EXISTS idx_items_producto ON venta_items(producto_id);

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
}

const columnas = (tabla) => db.prepare(`PRAGMA table_info(${tabla})`).all().map((c) => c.name);

/** Bases creadas antes de precio_venta: se agrega con un margen del 25 % sobre el costo. */
function migrarProductos() {
  if (columnas('productos').includes('precio_venta')) return;
  db.exec(`
    ALTER TABLE productos ADD COLUMN precio_venta REAL;
    UPDATE productos SET precio_venta = ROUND(costo_unitario * 1.25, 1);
  `);
}

/**
 * Bases antiguas: «ventas» tenía una fila por producto (producto_id, cantidad, fecha_hora).
 * Cada fila antigua pasa a ser una venta de un solo producto; se conserva la fecha,
 * así que la tasa de llegadas λ (una venta = un cliente) no cambia.
 */
function migrarVentas() {
  const cols = columnas('ventas');
  if (!cols.includes('producto_id')) return;
  db.transaction(() => {
    db.exec(`
      DROP INDEX IF EXISTS idx_ventas_fecha;
      DROP INDEX IF EXISTS idx_ventas_producto;
      ALTER TABLE ventas RENAME TO ventas_antiguas;
      CREATE TABLE ventas (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        fecha_hora  TEXT    NOT NULL
      );
      CREATE TABLE IF NOT EXISTS venta_items (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        venta_id        INTEGER NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
        producto_id     INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
        cantidad        INTEGER NOT NULL CHECK (cantidad > 0),
        precio_unitario REAL    NOT NULL CHECK (precio_unitario >= 0),
        costo_unitario  REAL    NOT NULL CHECK (costo_unitario >= 0)
      );
      INSERT INTO ventas (id, fecha_hora) SELECT id, fecha_hora FROM ventas_antiguas;
      INSERT INTO venta_items (venta_id, producto_id, cantidad, precio_unitario, costo_unitario)
        SELECT v.id, v.producto_id, v.cantidad, p.precio_venta, p.costo_unitario
        FROM ventas_antiguas v JOIN productos p ON p.id = v.producto_id;
      DROP TABLE ventas_antiguas;
    `);
  })();
  console.log('Base de datos actualizada: las ventas ahora se guardan como carritos (venta + productos).');
}

/** Ventas que se quedaron sin productos (p. ej. al eliminar un producto) se borran. */
function borrarVentasVacias() {
  return db.prepare('DELETE FROM ventas WHERE id NOT IN (SELECT DISTINCT venta_id FROM venta_items)').run().changes;
}

module.exports = { db, crearTablas, borrarVentasVacias };
