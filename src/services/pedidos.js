/**
 * Pedidos a proveedores: Pendiente → Recibido.
 * Al recibir un pedido se suma su cantidad al stock del producto.
 * La fecha estimada de llegada por defecto es hoy + tiempo de entrega L del producto.
 */
const { db } = require('../db/database');
const { ErrorValidacion, ErrorNoEncontrado } = require('../errores');
const { formatearFechaLocal, esFechaISO } = require('../fechas');
const lotes = require('./lotes');

const MAX_CANTIDAD = 1000000;

/** 'YYYY-MM-DD' de hoy + n días (hora local). */
function sumarDias(n, base = new Date()) {
  const f = new Date(base);
  f.setDate(f.getDate() + Math.ceil(n));
  return formatearFechaLocal(f).slice(0, 10);
}

const SELECT_PEDIDO = `
  SELECT o.*, p.nombre AS producto, p.categoria, p.costo_unitario, p.costo_pedido, p.stock_actual,
         ROUND(o.cantidad * p.costo_unitario, 2) AS costo_estimado
  FROM pedidos o JOIN productos p ON p.id = o.producto_id`;

/** Lista de pedidos. estado: 'pendiente' | 'recibido' | (vacío = todos). Pendientes primero. */
function listar({ estado } = {}) {
  if (estado && !['pendiente', 'recibido'].includes(estado)) {
    throw new ErrorValidacion({ estado: 'El estado debe ser «pendiente» o «recibido».' });
  }
  const where = estado ? 'WHERE o.estado = @estado' : '';
  return db.prepare(`
    ${SELECT_PEDIDO} ${where}
    ORDER BY o.estado = 'recibido', CASE WHEN o.estado = 'pendiente' THEN o.fecha_estimada END ASC,
             o.fecha_recibido DESC, o.id DESC`).all({ estado });
}

function obtener(id) {
  const o = db.prepare(`${SELECT_PEDIDO} WHERE o.id = ?`).get(Number(id));
  if (!o) throw new ErrorNoEncontrado('El pedido no existe.');
  return o;
}

/** Pedidos pendientes agrupados por producto: { [producto_id]: { cantidad, fecha_estimada, pedidos } }. */
function pendientesPorProducto() {
  const filas = db.prepare(`
    SELECT producto_id, SUM(cantidad) AS cantidad, MIN(fecha_estimada) AS fecha_estimada, COUNT(*) AS pedidos
    FROM pedidos WHERE estado = 'pendiente' GROUP BY producto_id`).all();
  return Object.fromEntries(filas.map((f) => [f.producto_id, f]));
}

/** Agrega `pedido_pendiente` (o null) a cada producto. */
function conPendientes(productos) {
  const mapa = pendientesPorProducto();
  return productos.map((p) => ({ ...p, pedido_pendiente: mapa[p.id] || null }));
}

/** Crea un pedido pendiente. Body: { producto_id, cantidad, proveedor?, fecha_estimada? } */
function crear(datos = {}) {
  const errores = {};
  const producto_id = Number(datos.producto_id);
  const cantidad = datos.cantidad === '' || datos.cantidad == null ? NaN : Number(datos.cantidad);
  const proveedor = String(datos.proveedor ?? '').trim();
  const hoy = formatearFechaLocal().slice(0, 10);

  const p = Number.isInteger(producto_id) && producto_id > 0
    ? db.prepare('SELECT * FROM productos WHERE id = ?').get(producto_id) : null;
  if (!p) errores.producto_id = 'Elige el producto que vas a pedir.';

  if (Number.isNaN(cantidad)) errores.cantidad = 'Escribe cuántas unidades vas a pedir.';
  else if (!Number.isInteger(cantidad) || cantidad < 1) errores.cantidad = 'La cantidad debe ser un número entero mayor o igual a 1 (sin negativos ni decimales).';
  else if (cantidad > MAX_CANTIDAD) errores.cantidad = 'La cantidad es demasiado grande. Revisa el número.';

  if (proveedor.length > 100) errores.proveedor = 'El nombre del proveedor puede tener como máximo 100 caracteres.';

  let fecha_estimada = String(datos.fecha_estimada ?? '').trim();
  if (!fecha_estimada && p) fecha_estimada = sumarDias(p.tiempo_entrega_dias);
  if (!fecha_estimada && !p) { /* sin producto no hay fecha sugerida: basta con el error del producto */ }
  else if (!esFechaISO(fecha_estimada)) errores.fecha_estimada = 'Elige una fecha de llegada válida.';
  else if (fecha_estimada < hoy) errores.fecha_estimada = 'La fecha de llegada no puede ser anterior a hoy.';

  if (Object.keys(errores).length) throw new ErrorValidacion(errores);

  const info = db.prepare(`
    INSERT INTO pedidos (producto_id, cantidad, proveedor, fecha_pedido, fecha_estimada, estado)
    VALUES (?, ?, ?, ?, ?, 'pendiente')`).run(producto_id, cantidad, proveedor || null, formatearFechaLocal(), fecha_estimada);
  return obtener(info.lastInsertRowid);
}

/** Marca el pedido como recibido y suma la cantidad al stock (en una sola transacción). */
const recibir = db.transaction((id, datos = {}) => {
  const o = obtener(id);
  if (o.estado === 'recibido') {
    throw new ErrorValidacion({ estado: 'Este pedido ya fue recibido.' }, 'Este pedido ya estaba marcado como recibido; el stock no se volvió a sumar.');
  }
  const fecha_caducidad = lotes.normalizarFecha(datos.fecha_caducidad);
  if (fecha_caducidad && fecha_caducidad < formatearFechaLocal().slice(0, 10)) {
    throw new ErrorValidacion({ fecha_caducidad: 'La fecha de caducidad de un lote recibido no puede estar vencida.' });
  }
  const upd = db.prepare(`UPDATE pedidos SET estado = 'recibido', fecha_recibido = ? WHERE id = ? AND estado = 'pendiente'`)
    .run(formatearFechaLocal(), o.id);
  if (upd.changes === 0) throw new ErrorValidacion({ estado: 'Este pedido ya fue recibido.' });
  lotes.crearLote(o.producto_id, o.cantidad, fecha_caducidad, 'pedido');
  db.prepare('UPDATE productos SET stock_actual = stock_actual + ? WHERE id = ?').run(o.cantidad, o.producto_id);
  return obtener(o.id);
});

/** Elimina un pedido pendiente (por ejemplo, si se canceló con el proveedor). */
function eliminar(id) {
  const o = obtener(id);
  if (o.estado === 'recibido') {
    throw new ErrorValidacion({ estado: 'No se puede eliminar un pedido recibido.' },
      'Este pedido ya se recibió y su mercadería está en el stock; no se puede eliminar.');
  }
  db.prepare('DELETE FROM pedidos WHERE id = ?').run(o.id);
  return { eliminado: o.id };
}

module.exports = { listar, obtener, crear, recibir, eliminar, pendientesPorProducto, conPendientes, sumarDias };
