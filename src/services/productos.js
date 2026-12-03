const { db, borrarVentasVacias } = require('../db/database');
const { ErrorValidacion, ErrorNoEncontrado } = require('../errores');
const lotes = require('./lotes');

const aNumero = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

/**
 * Valida y normaliza los datos de un producto.
 * Lanza ErrorValidacion con un mensaje por campo si algo no es válido.
 */
function validar(datos, idActual = null) {
  const errores = {};
  const nombre = String(datos.nombre ?? '').trim();
  const categoria = String(datos.categoria ?? '').trim();
  const stock = aNumero(datos.stock_actual);
  const c = aNumero(datos.costo_unitario);
  const pv = aNumero(datos.precio_venta);
  const K = aNumero(datos.costo_pedido);
  const i = aNumero(datos.porcentaje_mantener);
  const L = aNumero(datos.tiempo_entrega_dias);
  const d = aNumero(datos.demanda_anual);

  if (!nombre) errores.nombre = 'El nombre es obligatorio.';
  else if (nombre.length > 100) errores.nombre = 'Máximo 100 caracteres.';
  else {
    const repetido = db
      .prepare('SELECT id FROM productos WHERE LOWER(nombre) = LOWER(?) AND id IS NOT ?')
      .get(nombre, idActual);
    if (repetido) errores.nombre = 'Ya existe un producto con ese nombre.';
  }

  if (!categoria) errores.categoria = 'La categoría es obligatoria.';
  else if (categoria.length > 50) errores.categoria = 'Máximo 50 caracteres.';

  const vacio = 'Este dato es obligatorio.';
  if (Number.isNaN(stock)) errores.stock_actual = vacio;
  else if (!Number.isInteger(stock) || stock < 0)
    errores.stock_actual = 'El stock debe ser un número entero, 0 o mayor (sin negativos ni decimales).';
  if (Number.isNaN(c)) errores.costo_unitario = vacio;
  else if (!Number.isFinite(c) || c <= 0)
    errores.costo_unitario = 'El costo debe ser mayor a 0.';
  if (Number.isNaN(pv)) errores.precio_venta = vacio;
  else if (!Number.isFinite(pv) || pv <= 0)
    errores.precio_venta = 'El precio de venta debe ser mayor a 0.';
  else if (Number.isFinite(c) && c > 0 && pv < c)
    errores.precio_venta = 'El precio de venta debe ser mayor o igual al costo unitario.';
  if (Number.isNaN(K)) errores.costo_pedido = vacio;
  else if (!Number.isFinite(K) || K <= 0)
    errores.costo_pedido = 'El costo por pedido debe ser mayor a 0.';
  if (Number.isNaN(i)) errores.porcentaje_mantener = vacio;
  else if (!Number.isFinite(i) || i <= 0 || i > 100)
    errores.porcentaje_mantener = 'Debe ser un porcentaje mayor a 0 y hasta 100.';
  if (Number.isNaN(L)) errores.tiempo_entrega_dias = vacio;
  else if (!Number.isFinite(L) || L < 0 || L > 365)
    errores.tiempo_entrega_dias = 'Debe estar entre 0 y 365 días.';
  if (Number.isNaN(d)) errores.demanda_anual = vacio;
  else if (!Number.isFinite(d) || d <= 0)
    errores.demanda_anual = 'Las ventas al año deben ser mayores a 0.';

  if (Object.keys(errores).length) throw new ErrorValidacion(errores);

  return {
    nombre, categoria,
    stock_actual: stock,
    costo_unitario: c,
    precio_venta: pv,
    costo_pedido: K,
    porcentaje_mantener: i,
    tiempo_entrega_dias: L,
    demanda_anual: d,
  };
}

function listar() {
  const productos = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(DISTINCT COALESCE(v.ticket_id, v.id)) FROM ventas v WHERE v.producto_id = p.id) AS total_ventas,
      (SELECT COUNT(*) FROM pedidos o WHERE o.producto_id = p.id) AS total_pedidos
    FROM productos p ORDER BY p.nombre`).all();
  return productos.map((p) => ({
    ...p,
    stock_vendible: lotes.stockVendible(p.id),
    ...lotes.resumen(p.id),
  }));
}

function obtener(id) {
  const p = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(DISTINCT COALESCE(v.ticket_id, v.id)) FROM ventas v WHERE v.producto_id = p.id) AS total_ventas,
      (SELECT COUNT(*) FROM pedidos o WHERE o.producto_id = p.id) AS total_pedidos
    FROM productos p WHERE p.id = ?`).get(id);
  return p ? { ...p, stock_vendible: lotes.stockVendible(p.id), ...lotes.resumen(p.id) } : p;
}

function obtenerOFallar(id) {
  const p = obtener(id);
  if (!p) throw new ErrorNoEncontrado('Producto no encontrado');
  return p;
}

function crear(datos) {
  const p = validar(datos);
  const id = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO productos (nombre, categoria, stock_actual, costo_unitario, precio_venta, costo_pedido,
                             porcentaje_mantener, tiempo_entrega_dias, demanda_anual)
      VALUES (@nombre, @categoria, @stock_actual, @costo_unitario, @precio_venta, @costo_pedido,
              @porcentaje_mantener, @tiempo_entrega_dias, @demanda_anual)`).run(p);
    const productoId = Number(info.lastInsertRowid);
    lotes.migrarStockInicial(productoId, p.stock_actual);
    return productoId;
  })();
  return obtener(id);
}

function actualizar(id, datos) {
  const actual = obtenerOFallar(id);
  const p = validar(datos, id);
  if (p.stock_actual !== actual.stock_actual) {
    throw new ErrorValidacion({ stock_actual: 'El stock se administra por lotes. Usa «Lotes» para agregar, asignar o retirar unidades.' });
  }
  db.prepare(`
    UPDATE productos SET nombre = @nombre, categoria = @categoria, stock_actual = @stock_actual,
      costo_unitario = @costo_unitario, precio_venta = @precio_venta, costo_pedido = @costo_pedido,
      porcentaje_mantener = @porcentaje_mantener, tiempo_entrega_dias = @tiempo_entrega_dias,
      demanda_anual = @demanda_anual
    WHERE id = @id`).run({ ...p, id });
  return obtener(id);
}

/**
 * Elimina el producto, sus pedidos y (por ON DELETE CASCADE) sus líneas de venta.
 * Las ventas que solo tenían ese producto quedan vacías y también se eliminan.
 */
function eliminar(id) {
  const p = obtenerOFallar(id);
  db.transaction(() => {
    db.prepare('DELETE FROM productos WHERE id = ?').run(id);
    borrarVentasVacias();
  })();
  return { eliminado: p.id, ventas_eliminadas: p.total_ventas, pedidos_eliminados: p.total_pedidos };
}

module.exports = { listar, obtenerOFallar, crear, actualizar, eliminar };
