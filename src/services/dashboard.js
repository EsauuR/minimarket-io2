/**
 * Dashboard: resume Inventarios, Ventas y Colas con los datos reales de la base de datos.
 */
const { db } = require('../db/database');
const { analizarProducto, eoqBasico } = require('./inventarios');
const { llegadasPorHora } = require('./ventas');
const { leerEntrada, optimizar, calcular } = require('./colas');
const { obtenerConfig } = require('./caja');
const { pendientesPorProducto } = require('./pedidos');

const MESES = 12;

// ---------- Inventario: EOQ vs política actual (pedir 1 mes de demanda) ----------

/**
 * Costo anual de una política de pedidos de tamaño Q:
 *   CT = d·c + (d/Q)·K + h·Q/2.  «variable» = pedir + mantener (lo único que depende de Q).
 */
function costosPolitica(Q, { d, K, c, h }) {
  const compra = d * c;
  const pedir = (d / Q) * K;
  const mantener = (h * Q) / 2;
  return { Q, compra, pedir, mantener, variable: pedir + mantener, total: compra + pedir + mantener };
}

/**
 * Compara, producto por producto, la política actual (Q = d/12, un mes de demanda, 12 pedidos al año)
 * con la política EOQ (Q* = √(2dK/h)). El ahorro anual es la diferencia de costos totales;
 * el costo de compra d·c es igual en ambas, así que todo el ahorro viene de pedir + mantener.
 */
function comparacionInventario(productos) {
  const detalle = productos.map((p) => {
    const params = { d: p.demanda_anual, K: p.costo_pedido, c: p.costo_unitario, i: p.porcentaje_mantener, L: p.tiempo_entrega_dias };
    const eoq = eoqBasico(params);
    const base = { ...params, h: eoq.h };
    const actual = costosPolitica(p.demanda_anual / MESES, base);
    const optimo = costosPolitica(eoq.Q, base);
    return { id: p.id, nombre: p.nombre, actual, eoq: optimo, ahorro: actual.total - optimo.total };
  });
  const suma = (pol, campo) => detalle.reduce((s, x) => s + x[pol][campo], 0);
  const total = (pol) => ({
    compra: suma(pol, 'compra'), pedir: suma(pol, 'pedir'), mantener: suma(pol, 'mantener'),
    variable: suma(pol, 'variable'), total: suma(pol, 'total'),
  });
  const actual = total('actual');
  const eoq = total('eoq');
  return {
    detalle,
    actual,
    eoq,
    ahorro: actual.total - eoq.total,
    ahorro_pct_variable: actual.variable > 0 ? ((actual.variable - eoq.variable) / actual.variable) * 100 : 0,
    ahorro_pct_total: actual.total > 0 ? ((actual.total - eoq.total) / actual.total) * 100 : 0,
  };
}

// ---------- Ventas: hoy y últimos 7 días ----------
/**
 * Por día: transacciones (ventas = clientes), unidades, importe cobrado (a precio de venta)
 * y ganancia = importe − costo de lo vendido.
 */
function ventasRecientes() {
  const { hoy } = db.prepare("SELECT date('now', 'localtime') AS hoy").get();
  const filas = db.prepare(`
    SELECT date(t.fecha_hora) AS dia, COUNT(DISTINCT t.id) AS transacciones, SUM(v.cantidad) AS unidades,
           ROUND(SUM(v.cantidad * COALESCE(v.precio_unitario, p.precio_venta)), 2) AS importe,
           ROUND(SUM(v.cantidad * (COALESCE(v.precio_unitario, p.precio_venta) -
             COALESCE(v.costo_unitario, p.costo_unitario))), 2) AS ganancia
    FROM tickets t
    JOIN ventas v ON v.ticket_id = t.id
    JOIN productos p ON p.id = v.producto_id
    WHERE date(t.fecha_hora) BETWEEN date(@hoy, '-6 days') AND @hoy
    GROUP BY dia`).all({ hoy });
  const mapa = Object.fromEntries(filas.map((f) => [f.dia, f]));

  // Los 7 días (de hace 6 días a hoy), con 0 en los días sin ventas
  const dias = [];
  const base = new Date(`${hoy}T12:00:00Z`);
  for (let k = 6; k >= 0; k--) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() - k);
    const iso = d.toISOString().slice(0, 10);
    dias.push(mapa[iso] || { dia: iso, transacciones: 0, unidades: 0, importe: 0, ganancia: 0 });
  }
  const sumar = (arr, k) => arr.reduce((s, x) => s + x[k], 0);
  return {
    hoy: dias[6],
    dias,
    semana: {
      transacciones: sumar(dias, 'transacciones'), unidades: sumar(dias, 'unidades'),
      importe: Math.round(sumar(dias, 'importe') * 100) / 100,
      ganancia: Math.round(sumar(dias, 'ganancia') * 100) / 100,
    },
  };
}

// ---------- Top 5 (últimos 30 días completos + hoy) ----------
function topProductos(limite = 5) {
  return db.prepare(`
    SELECT p.id, p.nombre, p.categoria, SUM(v.cantidad) AS unidades,
           COUNT(DISTINCT t.id) AS transacciones,
           ROUND(SUM(v.cantidad * COALESCE(v.precio_unitario, p.precio_venta)), 2) AS importe
    FROM ventas v JOIN tickets t ON t.id = v.ticket_id
    JOIN productos p ON p.id = v.producto_id
    WHERE date(t.fecha_hora) >= date('now', 'localtime', '-30 days')
    GROUP BY p.id ORDER BY unidades DESC, importe DESC LIMIT ?`).all(limite);
}

// ---------- Colas en la hora pico ----------

/**
 * Toma el λ de la hora pico (últimos 30 días, cada ticket = un cliente), la configuración de caja
 * guardada (μ = 60/tiempo, s, K, costos) y recomienda el número de cajas de menor costo por hora.
 */
function colasHoraPico() {
  const llegadas = llegadasPorHora(30);
  const cfg = obtenerConfig();
  if (!llegadas.pico || !cfg) return { hay_datos: false };

  const e = leerEntrada({
    lambda: llegadas.pico.lambda,
    tiempo_atencion_min: cfg.tiempo_atencion_min,
    num_cajas: cfg.num_cajas,
    capacidad_maxima: cfg.capacidad_maxima,
  });
  const costos = { cs: cfg.costo_cajero_hora, cw: cfg.costo_espera_cliente_hora };
  const opt = optimizar(e, costos);
  const recomendada = opt.filas.find((f) => f.s === opt.s_optimo) || null;
  const actual = calcular(e);

  return {
    hay_datos: true,
    hora: llegadas.pico.hora,
    clientes: llegadas.pico.clientes,
    dias: llegadas.dias,
    lambda: e.lambda,
    mu: e.mu,
    K: e.K,
    s_actual: e.s,
    actual: actual.estable
      ? { modelo: actual.modelo, rho: actual.rho, Wq: actual.Wq, L: actual.L, costo: e.s * costos.cs + actual.L * costos.cw }
      : { modelo: actual.modelo, rho: actual.rho, inestable: true },
    s_recomendado: opt.s_optimo,
    recomendada,
    por_hora: llegadas.porHora,
  };
}

function resumen() {
  const productos = db.prepare('SELECT * FROM productos ORDER BY nombre').all().map(analizarProducto);
  const pendientes = pendientesPorProducto();
  const porReponer = productos
    .filter((p) => p.pedir_ya)
    .map((p) => ({
      id: p.id, nombre: p.nombre, categoria: p.categoria,
      stock: p.stock_actual, R: p.eoq.R, Q: p.eoq.Q, L: p.tiempo_entrega_dias,
      pedido_pendiente: pendientes[p.id] || null,
    }))
    .sort((a, b) => a.stock / (a.R || 1) - b.stock / (b.R || 1)); // los más críticos primero

  return {
    total_productos: productos.length,
    pedidos_pendientes: Object.values(pendientes).reduce((s, x) => s + x.pedidos, 0),
    porReponer,
    inventario: comparacionInventario(productos),
    ventas: ventasRecientes(),
    top: topProductos(5),
    colas: colasHoraPico(),
  };
}

module.exports = { resumen };
