/**
 * Datos de ejemplo: 10 productos típicos de un minimarket boliviano (precios en Bs),
 * 300 ventas (carritos = clientes) distribuidas en los últimos 30 días con horarios realistas
 * y algunos pedidos a proveedores (recibidos y pendientes).
 *
 * Uso:
 *   - Automático al iniciar el servidor si la BD está vacía.
 *   - `npm run seed` para borrar todo y volver a generar los datos.
 */

const { formatearFechaLocal } = require('../fechas');

const PRODUCTOS = [
  // nombre, categoria, stock, c (Bs), precio de venta (Bs), K (Bs/pedido), i (% anual), L (días), d (unid/año)
  ['Arroz Grano de Oro 1 kg',        'Abarrotes', 120,  9.50, 11.50, 60, 20, 3, 3600],
  ['Aceite Fino 900 ml',             'Abarrotes',  22, 13.00, 15.50, 70, 20, 4, 2400], // R ≈ 26,3 → PEDIR YA
  ['Azúcar Guabirá 1 kg',            'Abarrotes', 100,  6.50,  7.50, 50, 18, 3, 3000],
  ['Fideo Lazzaroni Tallarín 400 g', 'Abarrotes',  90,  5.00,  6.00, 45, 20, 2, 2800],
  ['Leche PIL Entera 1 L',           'Lácteos',    10,  6.50,  8.00, 40, 25, 1, 4300], // R ≈ 11,8 → PEDIR YA
  ['Harina Famosa 1 kg',             'Abarrotes',  50,  6.00,  7.00, 45, 18, 3, 1500],
  ['Huevos (maple de 30)',           'Frescos',    25, 30.00, 36.00, 55, 30, 2,  700],
  ['Coca-Cola 2 L',                  'Bebidas',    70, 11.00, 13.50, 80, 22, 2, 2600],
  ['Café Copacabana 250 g',          'Abarrotes',   6, 22.00, 26.00, 50, 15, 5,  500], // R ≈ 6,8 → PEDIR YA
  ['Detergente Ace 900 g',           'Limpieza',   40, 14.50, 17.50, 55, 15, 5,  800],
];

// Pedidos de ejemplo: [índice del producto, cantidad, proveedor, pedido hace N días, recibido hace N días | null]
// La fecha estimada de llegada es la fecha del pedido + L. El de Café está en camino.
const PEDIDOS = [
  [0, 480, 'Distribuidora Grano de Oro', 25, 22],
  [7, 420, 'Embol S.A.',                 15, 13],
  [6,  90, 'Granja Avícola Santa Cruz',   8,  6],
  [8, 120, 'Café Copacabana',             2, null],
];

const CONFIG_CAJA = {
  num_cajas: 2,
  tiempo_atencion_min: 3,
  capacidad_maxima: null,        // NULL = capacidad infinita
  costo_cajero_hora: 15,         // Bs/hora
  costo_espera_cliente_hora: 10, // Bs/hora
};

// Peso relativo de ventas por hora (horario de atención 07:00 – 21:59).
// Picos al mediodía (12–13 h) y en la tarde (18–19 h).
const PESO_HORA = {
  7: 2, 8: 4, 9: 5, 10: 6, 11: 9, 12: 14, 13: 13, 14: 8,
  15: 6, 16: 7, 17: 10, 18: 13, 19: 12, 20: 8, 21: 4,
};

const CANTIDAD_PESOS = { 1: 55, 2: 25, 3: 12, 4: 5, 5: 3 };
// Productos distintos en un carrito
const ITEMS_PESOS = { 1: 50, 2: 28, 3: 14, 4: 8 };

// Generador pseudoaleatorio con semilla (resultados reproducibles)
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function elegirPonderado(pesos, rand) {
  const entradas = Object.entries(pesos);
  const total = entradas.reduce((s, [, p]) => s + p, 0);
  let r = rand() * total;
  for (const [clave, p] of entradas) {
    r -= p;
    if (r <= 0) return clave;
  }
  return entradas[entradas.length - 1][0];
}


/**
 * Genera `total` ventas (carritos). Cada carrito es UN cliente que llega a la caja,
 * así que la tasa de llegadas λ se calcula contando carritos, no productos.
 * Con la semilla 2032 la hora pico queda en 12:00–13:00 (40 clientes en 30 días, λ ≈ 1,33).
 */
function generarVentas(productoIds, demandas, preciosVenta, total = 300, dias = 30, seed = 2032) {
  const rand = mulberry32(seed);
  const pesosProducto = Object.fromEntries(productoIds.map((id, i) => [id, demandas[i]]));
  const ahora = new Date();
  const ventas = [];

  for (let n = 0; n < total; n++) {
    const diasAtras = 1 + Math.floor(rand() * dias); // ayer ... hace 30 días
    const hora = Number(elegirPonderado(PESO_HORA, rand));
    const fecha = new Date(ahora);
    fecha.setDate(ahora.getDate() - diasAtras);
    fecha.setHours(hora, Math.floor(rand() * 60), Math.floor(rand() * 60), 0);

    // Productos distintos del carrito
    const nItems = Number(elegirPonderado(ITEMS_PESOS, rand));
    const items = new Map();
    for (let k = 0; k < nItems * 3 && items.size < nItems; k++) {
      const id = Number(elegirPonderado(pesosProducto, rand));
      if (!items.has(id)) items.set(id, Number(elegirPonderado(CANTIDAD_PESOS, rand)));
    }
    ventas.push({
      fecha_hora: formatearFechaLocal(fecha),
      items: [...items].map(([producto_id, cantidad]) => ({ producto_id, cantidad })),
    });
  }
  return ventas.sort((a, b) => a.fecha_hora.localeCompare(b.fecha_hora));
}

function generarPedidos(productoIds, ahora = new Date()) {
  const haceDias = (n, h = 10) => { const f = new Date(ahora); f.setDate(f.getDate() - n); f.setHours(h, 0, 0, 0); return f; };
  return PEDIDOS.map(([i, cantidad, proveedor, pedidoHace, recibidoHace]) => {
    const fechaPedido = haceDias(pedidoHace, 9);
    const estimada = new Date(fechaPedido);
    estimada.setDate(estimada.getDate() + Math.ceil(PRODUCTOS[i][7]));
    return {
      producto_id: productoIds[i], cantidad, proveedor,
      fecha_pedido: formatearFechaLocal(fechaPedido),
      fecha_estimada: formatearFechaLocal(estimada).slice(0, 10),
      estado: recibidoHace === null ? 'pendiente' : 'recibido',
      fecha_recibido: recibidoHace === null ? null : formatearFechaLocal(haceDias(recibidoHace, 11)),
    };
  });
}

function sembrarDatos(db, { forzar = false } = {}) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM productos').get();
  if (n > 0 && !forzar) return false;

  const tx = db.transaction(() => {
    db.exec(`
      DELETE FROM ventas; DELETE FROM tickets; DELETE FROM pedidos; DELETE FROM productos; DELETE FROM config_caja;
      DELETE FROM sqlite_sequence WHERE name IN ('tickets', 'ventas', 'pedidos', 'productos', 'config_caja');
    `);

    const insProd = db.prepare(`
      INSERT INTO productos (nombre, categoria, stock_actual, costo_unitario, precio_venta, costo_pedido,
                             porcentaje_mantener, tiempo_entrega_dias, demanda_anual)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const ids = PRODUCTOS.map((p) => Number(insProd.run(...p).lastInsertRowid));
    const insLoteInicial = db.prepare(`
      INSERT INTO inventario_lotes
        (producto_id, cantidad_inicial, cantidad_actual, fecha_ingreso, fecha_caducidad, origen)
      VALUES (?, ?, ?, date('now', 'localtime'), NULL, 'semilla')`);
    ids.forEach((id, i) => {
      if (PRODUCTOS[i][2] > 0) insLoteInicial.run(id, PRODUCTOS[i][2], PRODUCTOS[i][2]);
    });
    const precio = Object.fromEntries(ids.map((id, i) => [id, { venta: PRODUCTOS[i][4], costo: PRODUCTOS[i][3] }]));

    const insTicket = db.prepare('INSERT INTO tickets (fecha_hora) VALUES (@fecha_hora)');
    const insVenta = db.prepare(`
      INSERT INTO ventas (ticket_id, producto_id, cantidad, precio_unitario, costo_unitario, fecha_hora)
      VALUES (@ticket_id, @producto_id, @cantidad, @precio_unitario, @costo_unitario, @fecha_hora)`);
    for (const venta of generarVentas(ids, PRODUCTOS.map((p) => p[8]), PRODUCTOS.map((p) => p[4]))) {
      const ticket_id = Number(insTicket.run({ fecha_hora: venta.fecha_hora }).lastInsertRowid);
      for (const item of venta.items) {
        insVenta.run({
          ticket_id, producto_id: item.producto_id, cantidad: item.cantidad,
          precio_unitario: precio[item.producto_id].venta,
          costo_unitario: precio[item.producto_id].costo,
          fecha_hora: venta.fecha_hora,
        });
      }
    }

    const insPedido = db.prepare(`
      INSERT INTO pedidos (producto_id, cantidad, proveedor, fecha_pedido, fecha_estimada, estado, fecha_recibido)
      VALUES (@producto_id, @cantidad, @proveedor, @fecha_pedido, @fecha_estimada, @estado, @fecha_recibido)`);
    for (const p of generarPedidos(ids)) insPedido.run(p);

    db.prepare(`
      INSERT INTO config_caja (num_cajas, tiempo_atencion_min, capacidad_maxima,
                               costo_cajero_hora, costo_espera_cliente_hora)
      VALUES (@num_cajas, @tiempo_atencion_min, @capacidad_maxima,
              @costo_cajero_hora, @costo_espera_cliente_hora)`).run(CONFIG_CAJA);
  });
  tx();
  console.log(`Datos de ejemplo cargados: ${PRODUCTOS.length} productos, 300 ventas (carritos), ${PEDIDOS.length} pedidos, 1 configuración de caja.`);
  return true;
}

module.exports = { sembrarDatos, PRODUCTOS, PEDIDOS, generarVentas };

// Ejecución directa: npm run seed
if (require.main === module) {
  const { db, crearTablas } = require('./database');
  crearTablas();
  sembrarDatos(db, { forzar: true });
  db.close();
}
