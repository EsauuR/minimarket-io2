const { db } = require('../db/database');
const { ErrorValidacion, ErrorNoEncontrado } = require('../errores');
const { formatearFechaLocal } = require('../fechas');

const DIAS_AVISO_CADUCIDAD = 15;
const MAX_CANTIDAD = 1000000;

const hoy = () => formatearFechaLocal().slice(0, 10);
const fechaValida = (valor) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.valueOf()) && fecha.toISOString().slice(0, 10) === valor;
};

function obtenerProducto(id) {
  const producto = db.prepare('SELECT * FROM productos WHERE id = ?').get(Number(id));
  if (!producto) throw new ErrorNoEncontrado('Producto no encontrado.');
  return producto;
}

function validarCantidad(valor, campo = 'cantidad') {
  const cantidad = valor === '' || valor == null ? NaN : Number(valor);
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD) {
    throw new ErrorValidacion({ [campo]: `La cantidad debe ser un entero entre 1 y ${MAX_CANTIDAD}.` });
  }
  return cantidad;
}

function normalizarFecha(fecha, campo = 'fecha_caducidad') {
  const valor = String(fecha ?? '').trim();
  if (!valor) return null;
  if (!fechaValida(valor)) throw new ErrorValidacion({ [campo]: 'La fecha de caducidad no es válida.' });
  return valor;
}

function crearLote(productoId, cantidad, fechaCaducidad = null, origen = 'manual') {
  return Number(db.prepare(`
    INSERT INTO inventario_lotes
      (producto_id, cantidad_inicial, cantidad_actual, fecha_ingreso, fecha_caducidad, origen)
    VALUES (?, ?, ?, ?, ?, ?)`)
    .run(productoId, cantidad, cantidad, formatearFechaLocal(), fechaCaducidad, origen).lastInsertRowid);
}

function migrarStockInicial(productoId, cantidad) {
  if (cantidad > 0) crearLote(productoId, cantidad, null, 'sin_fecha');
}

function resumen(productoId) {
  return db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN l.cantidad_actual > 0 AND date(l.fecha_caducidad) < date('now', 'localtime')
        THEN l.cantidad_actual ELSE 0 END), 0) AS stock_vencido,
      COALESCE(SUM(CASE WHEN l.cantidad_actual > 0 AND date(l.fecha_caducidad) >= date('now', 'localtime')
        AND date(l.fecha_caducidad) <= date('now', 'localtime', '+${DIAS_AVISO_CADUCIDAD} days')
        THEN l.cantidad_actual ELSE 0 END), 0) AS stock_por_vencer,
      COALESCE(SUM(CASE WHEN l.cantidad_actual > 0 AND l.fecha_caducidad IS NULL
        THEN l.cantidad_actual ELSE 0 END), 0) AS stock_sin_fecha,
      COALESCE(SUM(CASE WHEN l.cantidad_actual > 0 AND date(l.fecha_caducidad) < date('now', 'localtime')
        THEN 1 ELSE 0 END), 0) AS lotes_vencidos,
      COALESCE(SUM(CASE WHEN l.cantidad_actual > 0 AND date(l.fecha_caducidad) >= date('now', 'localtime')
        AND date(l.fecha_caducidad) <= date('now', 'localtime', '+${DIAS_AVISO_CADUCIDAD} days')
        THEN 1 ELSE 0 END), 0) AS lotes_por_vencer
    FROM inventario_lotes l WHERE l.producto_id = ?`).get(Number(productoId));
}

function stockVendible(productoId) {
  return db.prepare(`
    SELECT COALESCE(SUM(cantidad_actual), 0) AS cantidad
    FROM inventario_lotes
    WHERE producto_id = ?
      AND cantidad_actual > 0
      AND (fecha_caducidad IS NULL OR date(fecha_caducidad) >= date('now', 'localtime'))`)
    .get(Number(productoId)).cantidad;
}

function listar(productoId) {
  obtenerProducto(productoId);
  const lotes = db.prepare(`
    SELECT l.*,
      CASE
        WHEN l.fecha_caducidad IS NULL THEN 'sin_fecha'
        WHEN date(l.fecha_caducidad) < date('now', 'localtime') THEN 'vencido'
        WHEN date(l.fecha_caducidad) <= date('now', 'localtime', '+${DIAS_AVISO_CADUCIDAD} days') THEN 'por_vencer'
        ELSE 'vigente'
      END AS estado
    FROM inventario_lotes l
    WHERE l.producto_id = ?
    ORDER BY l.cantidad_actual = 0, l.fecha_caducidad IS NULL, l.fecha_caducidad, l.fecha_ingreso, l.id`)
    .all(Number(productoId));
  const historialMermas = db.prepare(`
    SELECT m.id, m.lote_id, m.cantidad, m.fecha_hora, m.motivo, l.fecha_caducidad
    FROM mermas m JOIN inventario_lotes l ON l.id = m.lote_id
    WHERE l.producto_id = ? ORDER BY m.id DESC LIMIT 50`).all(Number(productoId));
  const producto = obtenerProducto(productoId);
  return { producto, lotes, mermas: historialMermas, resumen: resumen(productoId) };
}

const registrar = db.transaction((productoId, datos = {}) => {
  obtenerProducto(productoId);
  const cantidad = validarCantidad(datos.cantidad);
  const fechaCaducidad = normalizarFecha(datos.fecha_caducidad);
  if (datos.modo !== undefined && !['nuevo', 'existente'].includes(datos.modo)) {
    throw new ErrorValidacion({ modo: 'Elige si vas a agregar stock nuevo o asignar unidades existentes.' });
  }
  const modo = datos.modo === 'existente' ? 'existente' : 'nuevo';
  if (modo === 'existente' && !fechaCaducidad) {
    throw new ErrorValidacion({ fecha_caducidad: 'Indica la fecha del lote que estás identificando.' });
  }

  if (modo === 'nuevo') {
    if (fechaCaducidad && fechaCaducidad < hoy()) {
      throw new ErrorValidacion({ fecha_caducidad: 'Un lote nuevo no puede ingresar con una fecha de caducidad pasada.' });
    }
    crearLote(Number(productoId), cantidad, fechaCaducidad, 'manual');
    db.prepare('UPDATE productos SET stock_actual = stock_actual + ? WHERE id = ?').run(cantidad, Number(productoId));
  } else {
    const disponibles = db.prepare(`
      SELECT id, cantidad_actual FROM inventario_lotes
      WHERE producto_id = ? AND fecha_caducidad IS NULL AND cantidad_actual > 0
      ORDER BY id`).all(Number(productoId));
    const totalSinFecha = disponibles.reduce((suma, lote) => suma + lote.cantidad_actual, 0);
    if (totalSinFecha < cantidad) {
      throw new ErrorValidacion({ cantidad: `Solo hay ${totalSinFecha} unidades sin fecha para asignar.` });
    }
    let restante = cantidad;
    for (const lote of disponibles) {
      const tomar = Math.min(restante, lote.cantidad_actual);
      if (tomar) db.prepare('UPDATE inventario_lotes SET cantidad_actual = cantidad_actual - ? WHERE id = ?').run(tomar, lote.id);
      restante -= tomar;
      if (!restante) break;
    }
    crearLote(Number(productoId), cantidad, fechaCaducidad, 'asignacion');
  }
  return listar(productoId);
});

function descontarDeLotes(productoId, cantidad, ventaId) {
  const hoyISO = hoy();
  const disponibles = db.prepare(`
    SELECT id, cantidad_actual FROM inventario_lotes
    WHERE producto_id = ? AND cantidad_actual > 0
      AND (fecha_caducidad IS NULL OR date(fecha_caducidad) >= ?)
    ORDER BY fecha_caducidad IS NULL, fecha_caducidad, fecha_ingreso, id`)
    .all(Number(productoId), hoyISO);
  const total = disponibles.reduce((suma, lote) => suma + lote.cantidad_actual, 0);
  if (total < cantidad) {
    const vencido = resumen(productoId).stock_vencido;
    const nombre = obtenerProducto(productoId).nombre;
    throw new ErrorValidacion(
      { cantidad: `Stock vendible insuficiente para ${nombre}: disponibles ${total}${vencido ? `; ${vencido} unidad(es) vencida(s) no se pueden vender` : ''}.` },
      `Stock vendible insuficiente para ${nombre}.`,
    );
  }

  let restante = cantidad;
  for (const lote of disponibles) {
    const tomar = Math.min(restante, lote.cantidad_actual);
    if (!tomar) continue;
    const actualizacion = db.prepare(`
      UPDATE inventario_lotes SET cantidad_actual = cantidad_actual - ?
      WHERE id = ? AND cantidad_actual >= ?`).run(tomar, lote.id, tomar);
    if (!actualizacion.changes) throw new ErrorValidacion({ cantidad: 'El stock del lote cambió; vuelve a intentarlo.' });
    db.prepare('INSERT INTO venta_lotes (venta_id, lote_id, cantidad) VALUES (?, ?, ?)').run(ventaId, lote.id, tomar);
    restante -= tomar;
    if (!restante) break;
  }
  const actualizacion = db.prepare(`
    UPDATE productos SET stock_actual = stock_actual - ? WHERE id = ? AND stock_actual >= ?`)
    .run(cantidad, Number(productoId), cantidad);
  if (!actualizacion.changes) throw new ErrorValidacion({ cantidad: 'El stock cambió; vuelve a intentarlo.' });
}

const retirarMerma = db.transaction((productoId, loteId, datos = {}) => {
  const cantidad = validarCantidad(datos.cantidad);
  const lote = db.prepare('SELECT * FROM inventario_lotes WHERE id = ? AND producto_id = ?')
    .get(Number(loteId), Number(productoId));
  if (!lote) throw new ErrorNoEncontrado('Lote no encontrado.');
  if (!lote.fecha_caducidad || lote.fecha_caducidad >= hoy()) {
    throw new ErrorValidacion({ lote: 'Solo se puede retirar como vencido un lote cuya fecha ya pasó.' });
  }
  if (cantidad > lote.cantidad_actual) {
    throw new ErrorValidacion({ cantidad: `Solo quedan ${lote.cantidad_actual} unidades en este lote.` });
  }
  const upd = db.prepare(`
    UPDATE inventario_lotes SET cantidad_actual = cantidad_actual - ?
    WHERE id = ? AND cantidad_actual >= ?`).run(cantidad, lote.id, cantidad);
  if (!upd.changes) throw new ErrorValidacion({ cantidad: 'El stock del lote cambió; vuelve a intentarlo.' });
  const productoActualizado = db.prepare('UPDATE productos SET stock_actual = stock_actual - ? WHERE id = ? AND stock_actual >= ?')
    .run(cantidad, Number(productoId), cantidad);
  if (!productoActualizado.changes) throw new ErrorValidacion({ cantidad: 'El stock del producto cambió; vuelve a intentarlo.' });
  db.prepare('INSERT INTO mermas (lote_id, cantidad, fecha_hora) VALUES (?, ?, ?)')
    .run(lote.id, cantidad, formatearFechaLocal());
  return listar(productoId);
});

module.exports = {
  DIAS_AVISO_CADUCIDAD,
  crearLote,
  listar,
  migrarStockInicial,
  normalizarFecha,
  registrar,
  resumen,
  stockVendible,
  descontarDeLotes,
  retirarMerma,
};
