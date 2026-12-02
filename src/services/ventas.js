/**
 * Caja / Ventas: registro de ventas (carritos), historial, demanda real y tasa de llegadas λ.
 *
 * Período de observación: los últimos N días COMPLETOS (de ayer hacia atrás).
 * El día de hoy se excluye porque todavía no termina y sesgaría los promedios.
 */
const { db } = require('../db/database');
const { ErrorValidacion, ErrorNoEncontrado } = require('../errores');
const { formatearFechaLocal, esFechaISO, contarDiaSemana } = require('../fechas');
const { eoqBasico, analizarProducto, DIAS_ANIO } = require('./inventarios');

const MAX_HISTORIAL = 500;

// ---------- Registro de venta (carrito) ----------
const MAX_ITEMS = 50;
const MAX_CANTIDAD = 10000;
const r2 = (x) => Math.round(x * 100) / 100;

/**
 * Lee el carrito: { items: [{ producto_id, cantidad }] }.
 * También acepta el formato antiguo { producto_id, cantidad } (un solo producto).
 * Si un producto aparece dos veces, se suman sus cantidades.
 */
function leerCarrito(datos) {
  const crudos = Array.isArray(datos.items) ? datos.items
    : datos.producto_id !== undefined ? [{ producto_id: datos.producto_id, cantidad: datos.cantidad }] : [];
  if (!crudos.length) throw new ErrorValidacion({ items: 'Agrega al menos un producto a la venta.' }, 'El carrito está vacío.');
  if (crudos.length > MAX_ITEMS) throw new ErrorValidacion({ items: `Una venta puede tener como máximo ${MAX_ITEMS} productos.` });

  const porProducto = new Map();
  for (const it of crudos) {
    const id = Number(it?.producto_id);
    const cant = it?.cantidad === '' || it?.cantidad == null ? NaN : Number(it.cantidad);
    if (!Number.isInteger(id) || id < 1) throw new ErrorValidacion({ items: 'Hay un producto no válido en el carrito.' });
    if (!Number.isInteger(cant) || cant < 1) {
      throw new ErrorValidacion({ items: 'Cada cantidad debe ser un número entero mayor o igual a 1.' }, 'Revisa las cantidades del carrito.');
    }
    porProducto.set(id, (porProducto.get(id) || 0) + cant);
  }
  for (const cant of porProducto.values()) {
    if (cant > MAX_CANTIDAD) throw new ErrorValidacion({ items: `La cantidad máxima por producto es ${MAX_CANTIDAD.toLocaleString('es-BO')}.` });
  }
  return [...porProducto].map(([producto_id, cantidad]) => ({ producto_id, cantidad }));
}

const registrarTx = db.transaction((items) => {
  const leer = db.prepare('SELECT * FROM productos WHERE id = ?');
  const productos = items.map((it) => {
    const p = leer.get(it.producto_id);
    if (!p) throw new ErrorNoEncontrado('Uno de los productos del carrito ya no existe. Actualiza la página.');
    if (p.stock_actual < it.cantidad) {
      throw new ErrorValidacion(
        { items: `Solo quedan ${p.stock_actual} unidad(es) de ${p.nombre}.` },
        `No hay stock suficiente de ${p.nombre}: quedan ${p.stock_actual}.`,
      );
    }
    return p;
  });

  const fecha_hora = formatearFechaLocal();
  const ventaId = Number(db.prepare('INSERT INTO ventas (fecha_hora) VALUES (?)').run(fecha_hora).lastInsertRowid);
  const insItem = db.prepare(`
    INSERT INTO venta_items (venta_id, producto_id, cantidad, precio_unitario, costo_unitario) VALUES (?, ?, ?, ?, ?)`);
  // Descuento condicionado: evita stock negativo incluso con ventas simultáneas
  const descontar = db.prepare('UPDATE productos SET stock_actual = stock_actual - ? WHERE id = ? AND stock_actual >= ?');

  const lineas = items.map((it, k) => {
    const p = productos[k];
    if (descontar.run(it.cantidad, p.id, it.cantidad).changes === 0) {
      throw new ErrorValidacion({ items: `No hay stock suficiente de ${p.nombre}.` });
    }
    insItem.run(ventaId, p.id, it.cantidad, p.precio_venta, p.costo_unitario);
    return {
      producto_id: p.id, producto: p.nombre, cantidad: it.cantidad,
      precio_unitario: p.precio_venta, subtotal: r2(it.cantidad * p.precio_venta),
      ganancia: r2(it.cantidad * (p.precio_venta - p.costo_unitario)),
    };
  });

  return {
    venta: {
      id: ventaId, fecha_hora, items: lineas,
      unidades: lineas.reduce((s, l) => s + l.cantidad, 0),
      total: r2(lineas.reduce((s, l) => s + l.subtotal, 0)),
      ganancia: r2(lineas.reduce((s, l) => s + l.ganancia, 0)),
    },
    // Productos con stock nuevo, R y pedir_ya
    productos: items.map((it) => analizarProducto(leer.get(it.producto_id))),
  };
});

/** Registra una venta (un carrito = un cliente atendido en caja). */
function registrar(datos) {
  return registrarTx(leerCarrito(datos || {}));
}

// ---------- Historial ----------
/** Totales de cada venta a partir de sus productos. */
const TOTALES_VENTA = `
  SELECT v.id, v.fecha_hora,
         COUNT(*) AS productos, SUM(i.cantidad) AS unidades,
         ROUND(SUM(i.cantidad * i.precio_unitario), 2) AS total,
         ROUND(SUM(i.cantidad * (i.precio_unitario - i.costo_unitario)), 2) AS ganancia,
         GROUP_CONCAT(i.cantidad || ' × ' || p.nombre, ' · ') AS detalle
  FROM ventas v
  JOIN venta_items i ON i.venta_id = v.id
  JOIN productos p ON p.id = i.producto_id`;

function listar({ desde, hasta, producto_id, limite = 50 } = {}) {
  const errores = {};
  if (desde && !esFechaISO(desde)) errores.desde = 'La fecha «desde» no es válida.';
  if (hasta && !esFechaISO(hasta)) errores.hasta = 'La fecha «hasta» no es válida.';
  if (desde && hasta && desde > hasta) errores.hasta = 'La fecha final debe ser igual o posterior a la inicial.';
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);

  const cond = [];
  const params = {};
  if (desde) { cond.push('date(v.fecha_hora) >= @desde'); params.desde = desde; }
  if (hasta) { cond.push('date(v.fecha_hora) <= @hasta'); params.hasta = hasta; }
  if (producto_id) {
    cond.push('v.id IN (SELECT venta_id FROM venta_items WHERE producto_id = @producto_id)');
    params.producto_id = Number(producto_id);
  }
  const where = cond.length ? 'WHERE ' + cond.join(' AND ') : '';

  const resumen = db.prepare(`
    SELECT COUNT(DISTINCT v.id) AS transacciones, COALESCE(SUM(i.cantidad), 0) AS unidades,
           ROUND(COALESCE(SUM(i.cantidad * i.precio_unitario), 0), 2) AS importe,
           ROUND(COALESCE(SUM(i.cantidad * (i.precio_unitario - i.costo_unitario)), 0), 2) AS ganancia
    FROM ventas v JOIN venta_items i ON i.venta_id = v.id ${where}`).get(params);

  const ventas = db.prepare(`
    ${TOTALES_VENTA} ${where}
    GROUP BY v.id
    ORDER BY v.fecha_hora DESC, v.id DESC
    LIMIT @limite`).all({ ...params, limite: Math.min(Math.max(Number(limite) || 50, 1), MAX_HISTORIAL) });

  return { ventas, resumen };
}

function ventasDeHoy() {
  return listar({ desde: formatearFechaLocal().slice(0, 10), limite: 20 });
}

/** Detalle de una venta (para volver a mostrar el comprobante). */
function obtener(id) {
  const v = db.prepare('SELECT * FROM ventas WHERE id = ?').get(Number(id));
  if (!v) throw new ErrorNoEncontrado('La venta no existe.');
  const items = db.prepare(`
    SELECT i.producto_id, p.nombre AS producto, i.cantidad, i.precio_unitario,
           ROUND(i.cantidad * i.precio_unitario, 2) AS subtotal,
           ROUND(i.cantidad * (i.precio_unitario - i.costo_unitario), 2) AS ganancia
    FROM venta_items i JOIN productos p ON p.id = i.producto_id
    WHERE i.venta_id = ? ORDER BY i.id`).all(v.id);
  return {
    id: v.id, fecha_hora: v.fecha_hora, items,
    unidades: items.reduce((s, l) => s + l.cantidad, 0),
    total: r2(items.reduce((s, l) => s + l.subtotal, 0)),
    ganancia: r2(items.reduce((s, l) => s + l.ganancia, 0)),
  };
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
    SELECT p.*, COALESCE(SUM(i.cantidad), 0) AS unidades_periodo, COUNT(i.id) AS transacciones_periodo
    FROM productos p
    LEFT JOIN (venta_items i JOIN ventas v ON v.id = i.venta_id AND ${FILTRO_PERIODO}) ON i.producto_id = p.id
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
 * Cada venta (un carrito completo, con uno o varios productos) = un cliente.
 * Por eso se cuentan filas de «ventas», no de «venta_items».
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

module.exports = { registrar, leerCarrito, listar, ventasDeHoy, obtener, demandaReal, actualizarDemanda, llegadasPorHora };
