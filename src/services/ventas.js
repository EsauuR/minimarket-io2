/**
 * Caja / Ventas: registro de ventas, historial, demanda real y tasa de llegadas λ.
 *
 * Período de observación: los últimos N días COMPLETOS (de ayer hacia atrás).
 * El día de hoy se excluye porque todavía no termina y sesgaría los promedios.
 */
const { db } = require('../db/database');
const { ErrorValidacion, ErrorNoEncontrado } = require('../errores');
const { formatearFechaLocal, esFechaISO, contarDiaSemana } = require('../fechas');
const { eoqBasico, analizarProducto, DIAS_ANIO } = require('./inventarios');

const MAX_HISTORIAL = 500;

// ---------- Registro de venta ----------
const registrarTx = db.transaction(({ producto_id, cantidad }) => {
  const p = db.prepare('SELECT * FROM productos WHERE id = ?').get(producto_id);
  if (!p) throw new ErrorNoEncontrado('El producto no existe.');
  if (p.stock_actual < cantidad) {
    throw new ErrorValidacion(
      { cantidad: `Stock insuficiente: solo hay ${p.stock_actual} unidad(es) de ${p.nombre}.` },
      'Stock insuficiente para registrar la venta.',
    );
  }
  // Descuento condicionado: evita stock negativo incluso con ventas simultáneas
  const upd = db.prepare('UPDATE productos SET stock_actual = stock_actual - ? WHERE id = ? AND stock_actual >= ?')
    .run(cantidad, producto_id, cantidad);
  if (upd.changes === 0) throw new ErrorValidacion({ cantidad: 'Stock insuficiente.' });

  const fecha_hora = formatearFechaLocal();
  const info = db.prepare('INSERT INTO ventas (producto_id, cantidad, fecha_hora) VALUES (?, ?, ?)')
    .run(producto_id, cantidad, fecha_hora);

  const actualizado = analizarProducto(db.prepare('SELECT * FROM productos WHERE id = ?').get(producto_id));
  return {
    venta: {
      id: Number(info.lastInsertRowid), producto_id, producto: p.nombre, cantidad, fecha_hora,
      importe: Math.round(cantidad * p.costo_unitario * 100) / 100,
    },
    producto: actualizado, // incluye stock nuevo, R y pedir_ya
  };
});

function registrar(datos) {
  const producto_id = Number(datos.producto_id);
  const cantidad = Number(datos.cantidad);
  const errores = {};
  if (!Number.isInteger(producto_id) || producto_id < 1) errores.producto_id = 'Selecciona un producto.';
  if (!Number.isInteger(cantidad) || cantidad < 1) errores.cantidad = 'La cantidad debe ser un entero mayor o igual a 1.';
  else if (cantidad > 10000) errores.cantidad = 'La cantidad máxima por venta es 10 000.';
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);
  return registrarTx({ producto_id, cantidad });
}

// ---------- Historial ----------
function listar({ desde, hasta, producto_id, limite = 50 } = {}) {
  const errores = {};
  if (desde && !esFechaISO(desde)) errores.desde = 'Fecha inválida.';
  if (hasta && !esFechaISO(hasta)) errores.hasta = 'Fecha inválida.';
  if (desde && hasta && desde > hasta) errores.hasta = 'La fecha final debe ser posterior a la inicial.';
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);

  const cond = [];
  const params = {};
  if (desde) { cond.push('date(v.fecha_hora) >= @desde'); params.desde = desde; }
  if (hasta) { cond.push('date(v.fecha_hora) <= @hasta'); params.hasta = hasta; }
  if (producto_id) { cond.push('v.producto_id = @producto_id'); params.producto_id = Number(producto_id); }
  const where = cond.length ? 'WHERE ' + cond.join(' AND ') : '';

  const resumen = db.prepare(`
    SELECT COUNT(*) AS transacciones, COALESCE(SUM(v.cantidad), 0) AS unidades,
           ROUND(COALESCE(SUM(v.cantidad * p.costo_unitario), 0), 2) AS importe
    FROM ventas v JOIN productos p ON p.id = v.producto_id ${where}`).get(params);

  const ventas = db.prepare(`
    SELECT v.id, v.producto_id, p.nombre AS producto, v.cantidad, v.fecha_hora,
           ROUND(v.cantidad * p.costo_unitario, 2) AS importe
    FROM ventas v JOIN productos p ON p.id = v.producto_id ${where}
    ORDER BY v.fecha_hora DESC, v.id DESC
    LIMIT @limite`).all({ ...params, limite: Math.min(Math.max(limite, 1), MAX_HISTORIAL) });

  return { ventas, resumen };
}

function ventasDeHoy() {
  return listar({ desde: formatearFechaLocal().slice(0, 10), limite: 20 });
}

// ---------- Período de observación ----------
function leerDias(dias) {
  const n = Number(dias ?? 30);
  if (!Number.isInteger(n) || n < 1 || n > 365) {
    throw new ErrorValidacion({ dias: 'El período debe ser un entero entre 1 y 365 días.' });
  }
  return n;
}

function periodo(dias) {
  return db.prepare(`
    SELECT date('now', 'localtime', @ini) AS desde, date('now', 'localtime', '-1 day') AS hasta`)
    .get({ ini: `-${dias} days` });
}

const FILTRO_PERIODO = `date(v.fecha_hora) BETWEEN @desde AND @hasta`;

// ---------- Demanda real ----------
/**
 * d_real = (unidades vendidas en N días / N) · 365
 */
function demandaReal(diasParam) {
  const dias = leerDias(diasParam);
  const per = periodo(dias);
  const filas = db.prepare(`
    SELECT p.*, COALESCE(SUM(v.cantidad), 0) AS unidades_periodo, COUNT(v.id) AS transacciones_periodo
    FROM productos p
    LEFT JOIN ventas v ON v.producto_id = p.id AND ${FILTRO_PERIODO}
    GROUP BY p.id ORDER BY p.nombre`).all(per);

  const productos = filas.map((p) => {
    const d_real = Math.round((p.unidades_periodo / dias) * DIAS_ANIO);
    const params = { K: p.costo_pedido, c: p.costo_unitario, i: p.porcentaje_mantener, L: p.tiempo_entrega_dias };
    const actual = eoqBasico({ ...params, d: p.demanda_anual });
    const real = d_real > 0 ? eoqBasico({ ...params, d: d_real }) : null;
    return {
      id: p.id, nombre: p.nombre, categoria: p.categoria,
      unidades_periodo: p.unidades_periodo,
      transacciones_periodo: p.transacciones_periodo,
      d_actual: p.demanda_anual,
      d_real,
      diferencia_pct: p.demanda_anual > 0 ? ((d_real - p.demanda_anual) / p.demanda_anual) * 100 : null,
      Q_actual: actual.Q, Q_real: real?.Q ?? null,
      R_actual: actual.R, R_real: real?.R ?? null,
    };
  });
  return { dias, ...per, productos };
}

/** Actualiza demanda_anual con la demanda real. ids = null → todos los productos. */
function actualizarDemanda({ ids = null, dias } = {}) {
  const datos = demandaReal(dias);
  const seleccion = ids === null
    ? datos.productos
    : datos.productos.filter((p) => ids.map(Number).includes(p.id));
  if (ids !== null && seleccion.length === 0) throw new ErrorNoEncontrado('No se encontraron los productos indicados.');

  const actualizados = [];
  const omitidos = [];
  const upd = db.prepare('UPDATE productos SET demanda_anual = ? WHERE id = ?');
  db.transaction(() => {
    for (const p of seleccion) {
      if (p.d_real <= 0) {
        omitidos.push({ id: p.id, nombre: p.nombre, motivo: 'Sin ventas en el período (d debe ser mayor a 0).' });
        continue;
      }
      upd.run(p.d_real, p.id);
      actualizados.push({ id: p.id, nombre: p.nombre, antes: p.d_actual, despues: p.d_real });
    }
  })();
  return { dias: datos.dias, desde: datos.desde, hasta: datos.hasta, actualizados, omitidos };
}

// ---------- Tasa de llegadas λ por hora ----------
function leerDiaSemana(dia) {
  if (dia === undefined || dia === null || dia === '') return null;
  const n = Number(dia);
  if (!Number.isInteger(n) || n < 0 || n > 6) {
    throw new ErrorValidacion({ dia: 'El día de la semana debe ser un entero de 0 (domingo) a 6 (sábado).' });
  }
  return n;
}

/**
 * Cada venta = un cliente.
 * λ_h = (clientes que llegaron en la franja h durante el período) / (días del período)   [clientes/hora]
 *
 * Con `dia` (0 = domingo … 6 = sábado) solo se cuentan las ventas de ese día de la semana
 * y se divide entre las veces que ese día aparece en el período:
 * λ_{d,h} = (clientes del día d en la franja h) / (número de días d en el período).
 */
function llegadasPorHora(diasParam, diaParam) {
  const dias = leerDias(diasParam);
  const dia = leerDiaSemana(diaParam);
  const per = periodo(dias);
  const conteo = dia === null
    ? db.prepare(`
      SELECT CAST(strftime('%H', v.fecha_hora) AS INTEGER) AS hora, COUNT(*) AS clientes
      FROM ventas v WHERE ${FILTRO_PERIODO}
      GROUP BY hora ORDER BY hora`).all(per)
    : db.prepare(`
      SELECT CAST(strftime('%H', v.fecha_hora) AS INTEGER) AS hora, COUNT(*) AS clientes
      FROM ventas v WHERE ${FILTRO_PERIODO} AND CAST(strftime('%w', v.fecha_hora) AS INTEGER) = @dia
      GROUP BY hora ORDER BY hora`).all({ ...per, dia });
  // Días que se observaron: todo el período, o solo las veces que aparece ese día de la semana
  const observados = dia === null ? dias : contarDiaSemana(per.desde, per.hasta, dia);

  const mapa = Object.fromEntries(conteo.map((r) => [r.hora, r.clientes]));
  const horasConDatos = conteo.map((r) => r.hora);
  // Franja mostrada: horario de atención típico 07–21 h, ampliado si hay ventas fuera de él
  const desdeH = Math.min(7, ...horasConDatos);
  const hastaH = Math.max(21, ...horasConDatos);

  const porHora = [];
  for (let h = desdeH; h <= hastaH; h++) {
    const clientes = mapa[h] || 0;
    porHora.push({ hora: h, clientes, lambda: observados ? clientes / observados : 0 });
  }

  const total = porHora.reduce((s, r) => s + r.clientes, 0);
  const pico = total ? porHora.reduce((a, b) => (b.lambda > a.lambda ? b : a)) : null;
  const horasAtencion = porHora.length;

  return {
    dias, ...per, porHora, pico,
    dia_semana: dia,
    dias_observados: observados,
    total_clientes: total,
    lambda_promedio: observados ? total / (observados * horasAtencion) : 0, // promedio sobre el horario de atención
    horas_atencion: horasAtencion,
  };
}

module.exports = { registrar, listar, ventasDeHoy, demandaReal, actualizarDemanda, llegadasPorHora };
