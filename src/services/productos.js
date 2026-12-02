const { db } = require('../db/database');
const { ErrorValidacion, ErrorNoEncontrado } = require('../errores');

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

  if (!Number.isInteger(stock) || stock < 0)
    errores.stock_actual = 'Debe ser un número entero mayor o igual a 0.';
  if (!Number.isFinite(c) || c <= 0)
    errores.costo_unitario = 'El costo unitario debe ser mayor a 0.';
  if (!Number.isFinite(K) || K <= 0)
    errores.costo_pedido = 'El costo por pedido debe ser mayor a 0.';
  if (!Number.isFinite(i) || i <= 0 || i > 100)
    errores.porcentaje_mantener = 'Debe estar entre 0 y 100 % (sin incluir 0).';
  if (!Number.isFinite(L) || L < 0 || L > 365)
    errores.tiempo_entrega_dias = 'Debe estar entre 0 y 365 días.';
  if (!Number.isFinite(d) || d <= 0)
    errores.demanda_anual = 'La demanda anual debe ser mayor a 0.';

  if (Object.keys(errores).length) throw new ErrorValidacion(errores);

  return {
    nombre, categoria,
    stock_actual: stock,
    costo_unitario: c,
    costo_pedido: K,
    porcentaje_mantener: i,
    tiempo_entrega_dias: L,
    demanda_anual: d,
  };
}

function listar() {
  return db.prepare('SELECT * FROM productos ORDER BY nombre').all();
}

function obtener(id) {
  return db.prepare(`
    SELECT p.*, (SELECT COUNT(*) FROM ventas v WHERE v.producto_id = p.id) AS total_ventas
    FROM productos p WHERE p.id = ?`).get(id);
}

function obtenerOFallar(id) {
  const p = obtener(id);
  if (!p) throw new ErrorNoEncontrado('Producto no encontrado');
  return p;
}

function crear(datos) {
  const p = validar(datos);
  const info = db.prepare(`
    INSERT INTO productos (nombre, categoria, stock_actual, costo_unitario, costo_pedido,
                           porcentaje_mantener, tiempo_entrega_dias, demanda_anual)
    VALUES (@nombre, @categoria, @stock_actual, @costo_unitario, @costo_pedido,
            @porcentaje_mantener, @tiempo_entrega_dias, @demanda_anual)`).run(p);
  return obtener(Number(info.lastInsertRowid));
}

function actualizar(id, datos) {
  obtenerOFallar(id);
  const p = validar(datos, id);
  db.prepare(`
    UPDATE productos SET nombre = @nombre, categoria = @categoria, stock_actual = @stock_actual,
      costo_unitario = @costo_unitario, costo_pedido = @costo_pedido,
      porcentaje_mantener = @porcentaje_mantener, tiempo_entrega_dias = @tiempo_entrega_dias,
      demanda_anual = @demanda_anual
    WHERE id = @id`).run({ ...p, id });
  return obtener(id);
}

/** Registra un pedido recibido: suma la cantidad al stock actual. */
function reponer(id, datos) {
  obtenerOFallar(id);
  const cantidad = aNumero(datos.cantidad);
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 1000000) {
    throw new ErrorValidacion({ cantidad: 'Ingresa un número entero entre 1 y 1 000 000.' });
  }
  db.prepare('UPDATE productos SET stock_actual = stock_actual + ? WHERE id = ?').run(cantidad, id);
  return obtener(id);
}

/** Elimina el producto y (por ON DELETE CASCADE) sus ventas. */
function eliminar(id) {
  const p = obtenerOFallar(id);
  db.prepare('DELETE FROM productos WHERE id = ?').run(id);
  return { eliminado: p.id, ventas_eliminadas: p.total_ventas };
}

module.exports = { listar, obtenerOFallar, crear, actualizar, reponer, eliminar };
