/**
 * Caja / Ventas: registro de ventas, historial, demanda real y tasa de llegadas λ.
 *
 * Período de observación: los últimos N días COMPLETOS (de ayer hacia atrás).
 * El día de hoy se excluye porque todavía no termina y sesgaría los promedios.
 */
const { db } = require('../db/database');
const { ErrorValidacion, ErrorNoEncontrado } = require('../errores');
const { formatearFechaLocal, esFechaISO } = require('../fechas');
const { eoqBasico, analizarProducto, DIAS_ANIO } = require('./inventarios');

const MAX_HISTORIAL = 500;

// ---------- Registro de ticket ----------
const registrarTx = db.transaction((lineas) => {
  const productos = lineas.map((linea) => {
    const producto = db.prepare('SELECT * FROM productos WHERE id = ?').get(linea.producto_id);
    if (!producto) throw new ErrorNoEncontrado(`El producto ${linea.producto_id} no existe.`);
    return { ...linea, producto };
  });

  productos.forEach(({ cantidad, producto }, indice) => {
    if (producto.stock_actual < cantidad) {
      throw new ErrorValidacion(
        { [`lineas.${indice}.cantidad`]: `Stock insuficiente para ${producto.nombre}: disponibles ${producto.stock_actual}, solicitadas ${cantidad}.` },
        `Stock insuficiente para ${producto.nombre}: disponibles ${producto.stock_actual}, solicitadas ${cantidad}.`,
      );
    }
  });

  const fecha_hora = formatearFechaLocal();
  const ticket_id = Number(db.prepare('INSERT INTO tickets (fecha_hora) VALUES (?)').run(fecha_hora).lastInsertRowid);
  const descontar = db.prepare(
    'UPDATE productos SET stock_actual = stock_actual - ? WHERE id = ? AND stock_actual >= ?');
  const insertarLinea = db.prepare(`
    INSERT INTO ventas (ticket_id, producto_id, cantidad, precio_unitario, fecha_hora)
    VALUES (@ticket_id, @producto_id, @cantidad, @precio_unitario, @fecha_hora)`);

  const lineasTicket = productos.map(({ producto, producto_id, cantidad }, indice) => {
    const actualizado = descontar.run(cantidad, producto_id, cantidad);
    if (actualizado.changes === 0) {
      throw new ErrorValidacion(
        { [`lineas.${indice}.cantidad`]: `El stock de ${producto.nombre} cambió; vuelve a revisar la cantidad.` },
        `El stock de ${producto.nombre} cambió; vuelve a revisar la cantidad.`,
      );
    }
    const precio_unitario = producto.precio_venta;
    const info = insertarLinea.run({
      ticket_id, producto_id, cantidad, precio_unitario, fecha_hora,
    });
    return {
      id: Number(info.lastInsertRowid),
      producto_id,
      producto: producto.nombre,
      cantidad,
      precio_unitario,
      importe: Math.round(cantidad * precio_unitario * 100) / 100,
    };
  });

  const productosActualizados = lineasTicket.map((linea) =>
    analizarProducto(db.prepare('SELECT * FROM productos WHERE id = ?').get(linea.producto_id)));
  const ticket = {
    id: ticket_id,
    fecha_hora,
    lineas: lineasTicket,
    unidades: lineasTicket.reduce((total, linea) => total + linea.cantidad, 0),
    total: Math.round(lineasTicket.reduce((total, linea) => total + linea.importe, 0) * 100) / 100,
  };
  return {
    ticket,
    productos: productosActualizados,
    ...(lineasTicket.length === 1 ? { venta: { ...lineasTicket[0], fecha_hora, ticket_id }, producto: productosActualizados[0] } : {}),
  };
});

function registrar(datos = {}) {
  const crudas = Array.isArray(datos.lineas)
    ? datos.lineas
    : (datos.producto_id !== undefined || datos.cantidad !== undefined ? [datos] : []);
  const errores = {};
  if (!crudas.length) errores.lineas = 'Agrega al menos un producto al ticket.';
  const cantidades = new Map();
  crudas.forEach((linea, indice) => {
    const producto_id = Number(linea?.producto_id);
    const cantidad = Number(linea?.cantidad);
    if (!Number.isInteger(producto_id) || producto_id < 1) {
      errores[`lineas.${indice}.producto_id`] = 'Selecciona un producto.';
    }
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 10000) {
      errores[`lineas.${indice}.cantidad`] = 'La cantidad debe ser un entero entre 1 y 10 000.';
    }
    if (Number.isInteger(producto_id) && producto_id > 0 && Number.isInteger(cantidad) && cantidad > 0) {
      cantidades.set(producto_id, (cantidades.get(producto_id) || 0) + cantidad);
      if (cantidades.get(producto_id) > 10000) {
        errores[`lineas.${indice}.cantidad`] = 'El total por producto no puede superar 10 000 unidades.';
      }
    }
  });
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);
  return registrarTx([...cantidades].map(([producto_id, cantidad]) => ({ producto_id, cantidad })));
}

// ---------- Historial ----------
function listar({ desde, hasta, producto_id, limite = 50 } = {}) {
  const errores = {};
  if (desde && !esFechaISO(desde)) errores.desde = 'Fecha inválida.';
  if (hasta && !esFechaISO(hasta)) errores.hasta = 'Fecha inválida.';
  if (desde && hasta && desde > hasta) errores.hasta = 'La fecha final debe ser posterior a la inicial.';
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);

  const cond = ['EXISTS (SELECT 1 FROM ventas vf WHERE vf.ticket_id = t.id)'];
  const params = {};
  if (desde) { cond.push('date(t.fecha_hora) >= @desde'); params.desde = desde; }
  if (hasta) { cond.push('date(t.fecha_hora) <= @hasta'); params.hasta = hasta; }
  if (producto_id) {
    cond.push('EXISTS (SELECT 1 FROM ventas vf WHERE vf.ticket_id = t.id AND vf.producto_id = @producto_id)');
    params.producto_id = Number(producto_id);
  }
  const where = cond.length ? 'WHERE ' + cond.join(' AND ') : '';

  const resumen = db.prepare(`
    SELECT COUNT(DISTINCT t.id) AS transacciones, COALESCE(SUM(v.cantidad), 0) AS unidades,
           ROUND(COALESCE(SUM(v.cantidad * COALESCE(v.precio_unitario, p.precio_venta)), 0), 2) AS importe
    FROM tickets t
    LEFT JOIN ventas v ON v.ticket_id = t.id
    LEFT JOIN productos p ON p.id = v.producto_id ${where}`).get(params);

  const tickets = db.prepare(`
    SELECT t.id, t.fecha_hora FROM tickets t ${where}
    ORDER BY t.fecha_hora DESC, t.id DESC
    LIMIT @limite`).all({ ...params, limite: Math.min(Math.max(limite, 1), MAX_HISTORIAL) });
  const lineas = tickets.length ? db.prepare(`
    SELECT v.id, v.ticket_id, v.producto_id, p.nombre AS producto, v.cantidad,
           COALESCE(v.precio_unitario, p.precio_venta) AS precio_unitario,
           ROUND(v.cantidad * COALESCE(v.precio_unitario, p.precio_venta), 2) AS importe
    FROM ventas v JOIN productos p ON p.id = v.producto_id
    WHERE v.ticket_id IN (${tickets.map(() => '?').join(',')})
    ORDER BY v.ticket_id, v.id`).all(...tickets.map((ticket) => ticket.id)) : [];
  const porTicket = new Map(tickets.map((ticket) => [ticket.id, []]));
  lineas.forEach((linea) => porTicket.get(linea.ticket_id).push(linea));
  const ventas = tickets.map((ticket) => {
    const detalle = porTicket.get(ticket.id);
    const unidades = detalle.reduce((total, linea) => total + linea.cantidad, 0);
    const importe = Math.round(detalle.reduce((total, linea) => total + linea.importe, 0) * 100) / 100;
    return {
      id: ticket.id,
      fecha_hora: ticket.fecha_hora,
      lineas: detalle,
      unidades,
      importe,
      producto: detalle.length === 1 ? detalle[0].producto : detalle.map((linea) => linea.producto).join(', '),
      cantidad: unidades,
      precio_unitario: detalle.length === 1 ? detalle[0].precio_unitario : null,
    };
  });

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
    SELECT p.*, COALESCE(SUM(v.cantidad), 0) AS unidades_periodo,
           COUNT(DISTINCT COALESCE(v.ticket_id, v.id)) AS transacciones_periodo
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
/**
 * Cada ticket = un cliente.
 * λ_h = (clientes que llegaron en la franja h durante el período) / (días del período)   [clientes/hora]
 */
function llegadasPorHora(diasParam) {
  const dias = leerDias(diasParam);
  const per = periodo(dias);
  const conteo = db.prepare(`
    SELECT CAST(strftime('%H', t.fecha_hora) AS INTEGER) AS hora, COUNT(*) AS clientes
    FROM tickets t
    WHERE date(t.fecha_hora) BETWEEN @desde AND @hasta
      AND EXISTS (SELECT 1 FROM ventas v WHERE v.ticket_id = t.id)
    GROUP BY hora ORDER BY hora`).all(per);

  const mapa = Object.fromEntries(conteo.map((r) => [r.hora, r.clientes]));
  const horasConDatos = conteo.map((r) => r.hora);
  // Franja mostrada: horario de atención típico 07–21 h, ampliado si hay ventas fuera de él
  const desdeH = Math.min(7, ...horasConDatos);
  const hastaH = Math.max(21, ...horasConDatos);

  const porHora = [];
  for (let h = desdeH; h <= hastaH; h++) {
    const clientes = mapa[h] || 0;
    porHora.push({ hora: h, clientes, lambda: clientes / dias });
  }

  const total = porHora.reduce((s, r) => s + r.clientes, 0);
  const pico = total ? porHora.reduce((a, b) => (b.lambda > a.lambda ? b : a)) : null;
  const horasAtencion = porHora.length;

  return {
    dias, ...per, porHora, pico,
    total_clientes: total,
    lambda_promedio: total / (dias * horasAtencion), // promedio sobre el horario de atención
    horas_atencion: horasAtencion,
  };
}

module.exports = { registrar, listar, ventasDeHoy, demandaReal, actualizarDemanda, llegadasPorHora };
