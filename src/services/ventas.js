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
const lotes = require('./lotes');
const productosService = require('./productos');

const MAX_HISTORIAL = 500;
const r2 = (n) => Math.round(n * 100) / 100;

// ---------- Registro de ticket ----------
const registrarTx = db.transaction((lineas) => {
  const productos = lineas.map((linea) => {
    const producto = db.prepare('SELECT * FROM productos WHERE id = ?').get(linea.producto_id);
    if (!producto) throw new ErrorNoEncontrado(`El producto ${linea.producto_id} no existe.`);
    return { ...linea, producto };
  });

  productos.forEach(({ cantidad, producto }, indice) => {
    const disponibles = lotes.stockVendible(producto.id);
    if (disponibles < cantidad) {
      const vencidas = lotes.resumen(producto.id).stock_vencido;
      const detalleVencidas = vencidas ? `; ${vencidas} unidad(es) vencida(s) no se pueden vender` : '';
      throw new ErrorValidacion(
        { [`lineas.${indice}.cantidad`]: `Stock insuficiente para ${producto.nombre}: solo ${disponibles} unidad(es) son vendibles, se solicitaron ${cantidad}${detalleVencidas}.` },
        `Stock insuficiente para ${producto.nombre}.`,
      );
    }
  });

  const fecha_hora = formatearFechaLocal();
  const ticket_id = Number(db.prepare('INSERT INTO tickets (fecha_hora) VALUES (?)').run(fecha_hora).lastInsertRowid);
  const insertarLinea = db.prepare(`
    INSERT INTO ventas (ticket_id, producto_id, cantidad, precio_unitario, costo_unitario, fecha_hora)
    VALUES (@ticket_id, @producto_id, @cantidad, @precio_unitario, @costo_unitario, @fecha_hora)`);

  const lineasTicket = productos.map(({ producto, producto_id, cantidad }, indice) => {
    const precio_unitario = producto.precio_venta;
    const costo_unitario = producto.costo_unitario;
    const info = insertarLinea.run({ ticket_id, producto_id, cantidad, precio_unitario, costo_unitario, fecha_hora });
    try {
      lotes.descontarDeLotes(producto_id, cantidad, Number(info.lastInsertRowid));
    } catch (error) {
      if (error instanceof ErrorValidacion) {
        throw new ErrorValidacion(
          { [`lineas.${indice}.cantidad`]: error.errores?.cantidad || error.message },
          error.message,
        );
      }
      throw error;
    }
    return {
      id: Number(info.lastInsertRowid),
      producto_id,
      producto: producto.nombre,
      cantidad,
      precio_unitario,
      costo_unitario,
      importe: Math.round(cantidad * precio_unitario * 100) / 100,
      ganancia: Math.round(cantidad * (precio_unitario - costo_unitario) * 100) / 100,
    };
  });

  const productosActualizados = lineasTicket.map((linea) =>
    analizarProducto(productosService.obtenerOFallar(linea.producto_id)));
  const ticket = {
    id: ticket_id,
    fecha_hora,
    lineas: lineasTicket,
    unidades: lineasTicket.reduce((total, linea) => total + linea.cantidad, 0),
    total: Math.round(lineasTicket.reduce((total, linea) => total + linea.importe, 0) * 100) / 100,
    ganancia: Math.round(lineasTicket.reduce((total, linea) => total + linea.ganancia, 0) * 100) / 100,
  };
  const venta = {
    ...(lineasTicket.length === 1 ? lineasTicket[0] : {}),
    id: ticket.id,
    fecha_hora,
    items: lineasTicket.map((linea) => ({ ...linea, subtotal: linea.importe })),
    unidades: ticket.unidades,
    total: ticket.total,
    ganancia: ticket.ganancia,
  };
  return {
    ticket,
    venta,
    productos: productosActualizados,
    ...(lineasTicket.length === 1 ? { producto: productosActualizados[0] } : {}),
  };
});

function registrar(datos = {}) {
  const campoLineas = Array.isArray(datos.items) && !Array.isArray(datos.lineas) ? 'items' : 'lineas';
  const crudas = Array.isArray(datos.lineas) ? datos.lineas
    : Array.isArray(datos.items) ? datos.items
    : (datos.producto_id !== undefined || datos.cantidad !== undefined ? [datos] : []);
  const errores = {};
  if (!crudas.length) errores[campoLineas] = 'Agrega al menos un producto al ticket.';
  const cantidades = new Map();
  crudas.forEach((linea, indice) => {
    const producto_id = Number(linea?.producto_id);
    const cantidad = Number(linea?.cantidad);
    if (!Number.isInteger(producto_id) || producto_id < 1) {
      errores[campoLineas] = 'Selecciona un producto.';
    }
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 10000) {
      errores[campoLineas] = 'La cantidad debe ser un entero entre 1 y 10 000.';
    }
    if (Number.isInteger(producto_id) && producto_id > 0 && Number.isInteger(cantidad) && cantidad > 0) {
      cantidades.set(producto_id, (cantidades.get(producto_id) || 0) + cantidad);
      if (cantidades.get(producto_id) > 10000) {
        errores[campoLineas] = 'El total por producto no puede superar 10 000 unidades.';
      }
    }
  });
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);
  return registrarTx([...cantidades].map(([producto_id, cantidad]) => ({ producto_id, cantidad })));
}

// ---------- Historial ----------

function listar({ desde, hasta, producto_id, limite = 50 } = {}) {
  const errores = {};
  if (desde && !esFechaISO(desde)) errores.desde = 'La fecha «desde» no es válida.';
  if (hasta && !esFechaISO(hasta)) errores.hasta = 'La fecha «hasta» no es válida.';
  if (desde && hasta && desde > hasta) errores.hasta = 'La fecha final debe ser igual o posterior a la inicial.';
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
           ROUND(COALESCE(SUM(v.cantidad * COALESCE(v.precio_unitario, p.precio_venta)), 0), 2) AS importe,
           ROUND(COALESCE(SUM(v.cantidad * (COALESCE(v.precio_unitario, p.precio_venta) -
             COALESCE(v.costo_unitario, p.costo_unitario))), 0), 2) AS ganancia
    FROM tickets t
    LEFT JOIN ventas v ON v.ticket_id = t.id
    LEFT JOIN productos p ON p.id = v.producto_id ${where}`).get(params);

  const tickets = db.prepare(`
    SELECT t.id, t.fecha_hora FROM tickets t ${where}
    ORDER BY t.fecha_hora DESC, t.id DESC
    LIMIT @limite`).all({ ...params, limite: Math.min(Math.max(Number(limite) || 50, 1), MAX_HISTORIAL) });
  const lineas = tickets.length ? db.prepare(`
    SELECT v.id, v.ticket_id, v.producto_id, p.nombre AS producto, v.cantidad,
           COALESCE(v.precio_unitario, p.precio_venta) AS precio_unitario,
           COALESCE(v.costo_unitario, p.costo_unitario) AS costo_unitario,
           ROUND(v.cantidad * COALESCE(v.precio_unitario, p.precio_venta), 2) AS importe,
           ROUND(v.cantidad * (COALESCE(v.precio_unitario, p.precio_venta) -
             COALESCE(v.costo_unitario, p.costo_unitario)), 2) AS ganancia
    FROM ventas v JOIN productos p ON p.id = v.producto_id
    WHERE v.ticket_id IN (${tickets.map(() => '?').join(',')})
    ORDER BY v.ticket_id, v.id`).all(...tickets.map((ticket) => ticket.id)) : [];
  const porTicket = new Map(tickets.map((ticket) => [ticket.id, []]));
  lineas.forEach((linea) => porTicket.get(linea.ticket_id).push(linea));
  const ventas = tickets.map((ticket) => {
    const detalle = porTicket.get(ticket.id);
    const unidades = detalle.reduce((total, linea) => total + linea.cantidad, 0);
    const importe = Math.round(detalle.reduce((total, linea) => total + linea.importe, 0) * 100) / 100;
    const ganancia = Math.round(detalle.reduce((total, linea) => total + linea.ganancia, 0) * 100) / 100;
    return {
      id: ticket.id,
      fecha_hora: ticket.fecha_hora,
      lineas: detalle,
      unidades,
      importe,
      ganancia,
      total: importe,
      detalle: detalle.map((linea) => `${linea.cantidad} × ${linea.producto}`).join(' · '),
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

/** Detalle de una venta (para volver a mostrar el comprobante). */
function obtener(id) {
  const v = db.prepare('SELECT * FROM tickets WHERE id = ?').get(Number(id));
  if (!v) throw new ErrorNoEncontrado('La venta no existe.');
  const items = db.prepare(`
    SELECT i.producto_id, p.nombre AS producto, i.cantidad,
           COALESCE(i.precio_unitario, p.precio_venta) AS precio_unitario,
           COALESCE(i.costo_unitario, p.costo_unitario) AS costo_unitario,
           ROUND(i.cantidad * COALESCE(i.precio_unitario, p.precio_venta), 2) AS subtotal,
           ROUND(i.cantidad * (COALESCE(i.precio_unitario, p.precio_venta) -
             COALESCE(i.costo_unitario, p.costo_unitario)), 2) AS ganancia
    FROM ventas i JOIN productos p ON p.id = i.producto_id
    WHERE i.ticket_id = ? ORDER BY i.id`).all(v.id);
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

// ---------- Demanda real ----------
/**
 * d_real = (unidades vendidas en N días / N) · 365
 */
function demandaReal(diasParam) {
  const dias = leerDias(diasParam);
  const per = periodo(dias);
  const filas = db.prepare(`
    SELECT p.*, COALESCE(SUM(CASE WHEN t.id IS NOT NULL THEN v.cantidad ELSE 0 END), 0) AS unidades_periodo,
           COUNT(DISTINCT t.id) AS transacciones_periodo
    FROM productos p
    LEFT JOIN ventas v ON v.producto_id = p.id
    LEFT JOIN tickets t ON t.id = v.ticket_id AND date(t.fecha_hora) BETWEEN @desde AND @hasta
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
 * Cada ticket = un cliente.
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
  const filtroDia = dia === null ? '' : 'AND CAST(strftime(\'%w\', t.fecha_hora) AS INTEGER) = @dia';
  const conteo = db.prepare(`
    SELECT CAST(strftime('%H', t.fecha_hora) AS INTEGER) AS hora, COUNT(*) AS clientes
    FROM tickets t
    WHERE date(t.fecha_hora) BETWEEN @desde AND @hasta
      AND EXISTS (SELECT 1 FROM ventas v WHERE v.ticket_id = t.id)
      ${filtroDia}
    GROUP BY hora ORDER BY hora`).all(dia === null ? per : { ...per, dia });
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

module.exports = { registrar, listar, ventasDeHoy, obtener, demandaReal, actualizarDemanda, llegadasPorHora };
