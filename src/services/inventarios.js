/**
 * Teoría de Inventarios — notación de Hillier & Lieberman
 *
 *   d = demanda anual (unidades/año)
 *   K = costo fijo por pedido (Bs/pedido)
 *   c = costo unitario de compra (Bs/unidad)
 *   i = porcentaje anual de mantener (se guarda como %, p. ej. 20 → 0,20)
 *   h = i·c  costo de mantener una unidad durante un año (Bs/unidad·año)
 *   L = tiempo de entrega (días)
 *   p = costo de faltante por unidad y por año (Bs/unidad·año)
 *   r = tasa de producción/reabastecimiento (unidades/año), r > d
 *
 * Año de 365 días.
 */
const { ErrorValidacion } = require('../errores');

const DIAS_ANIO = 365;

/** h = i·c. El porcentaje i llega en % (20 → 0,20). */
const costoMantener = (c, iPct) => (iPct / 100) * c;

// ---------- Validación de entradas de la calculadora ----------

/**
 * Convierte a número los campos indicados y verifica sus rangos.
 * Lanza ErrorValidacion con un mensaje por campo si alguno no es válido.
 */
function leerNumeros(datos, reglas) {
  const errores = {};
  const salida = {};
  for (const [campo, { min = 0, inclusivo = false, max, etiqueta }] of Object.entries(reglas)) {
    const v = datos[campo] === '' || datos[campo] == null ? NaN : Number(datos[campo]);
    const bajoMin = inclusivo ? v < min : v <= min;
    if (!Number.isFinite(v) || bajoMin || (max !== undefined && v > max)) {
      errores[campo] = `${etiqueta} debe ser ${inclusivo ? 'mayor o igual a' : 'mayor a'} ${min}` +
        (max !== undefined ? ` y menor o igual a ${max}` : '') + '.';
    }
    salida[campo] = v;
  }
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);
  return salida;
}

const REGLAS_BASE = {
  d: { etiqueta: 'La demanda anual d' },
  K: { etiqueta: 'El costo por pedido K' },
  c: { etiqueta: 'El costo unitario c' },
  i: { etiqueta: 'El porcentaje de mantener i', max: 100 },
};

// ---------- EOQ básico ----------

/**
 * Costo total anual de pedir lotes de tamaño Q, desglosado:
 *   compra   = d·c
 *   pedir    = (d/Q)·K      (número de pedidos al año × costo por pedido)
 *   mantener = h·Q/2        (inventario promedio Q/2 × costo de mantener)
 *   CT       = d·c + (d/Q)·K + h·Q/2
 */
function costosEoq(Q, { d, K, c, h }) {
  const compra = d * c;
  const pedir = (d / Q) * K;
  const mantener = (h * Q) / 2;
  return { compra, pedir, mantener, total: compra + pedir + mantener };
}

/**
 * Modelo EOQ básico (lote económico).
 *   Q* = √(2dK/h)          cantidad óptima a pedir
 *   N  = d / Q*            pedidos por año
 *   T  = (Q* / d)·365      días entre pedidos
 *   R  = (d/365)·L         punto de reorden: stock al que hay que volver a pedir
 * En Q* el costo de pedir es igual al costo de mantener.
 */
function eoqBasico({ d, K, c, i, L = 0 }) {
  const h = costoMantener(c, i);
  const Q = Math.sqrt((2 * d * K) / h);
  return {
    h,
    Q,
    N: d / Q,
    T: (Q / d) * DIAS_ANIO,
    R: (d / DIAS_ANIO) * L,
    costos: costosEoq(Q, { d, K, c, h }),
  };
}

/** Pasa una fila de la tabla productos a la notación d, K, c, i, L. */
function paramsProducto(p) {
  return {
    d: p.demanda_anual,
    K: p.costo_pedido,
    c: p.costo_unitario,
    i: p.porcentaje_mantener,
    L: p.tiempo_entrega_dias,
  };
}

/** EOQ de un producto + alerta «PEDIR YA» cuando stock_actual ≤ R. */
function analizarProducto(p) {
  const eoq = eoqBasico(paramsProducto(p));
  return { ...p, eoq, pedir_ya: p.stock_actual <= eoq.R };
}

/**
 * Puntos de la curva de costos en función de Q (de 0,15·Q* a 3·Q*) para el gráfico.
 * «relevante» = pedir + mantener (los costos que dependen de Q).
 */
function curvaCostos(p, puntos = 80) {
  const params = paramsProducto(p);
  const opt = eoqBasico(params);
  const desde = Math.max(1, opt.Q * 0.15);
  const hasta = opt.Q * 3;
  const serie = [];
  for (let k = 0; k <= puntos; k++) {
    const Q = desde + ((hasta - desde) * k) / puntos;
    const cst = costosEoq(Q, { ...params, h: opt.h });
    serie.push({ Q, pedir: cst.pedir, mantener: cst.mantener, relevante: cst.pedir + cst.mantener, total: cst.total });
  }
  return { optimo: opt, serie };
}

// ---------- EOQ con faltantes planeados ----------

/**
 * Se permite que el inventario sea negativo (pedidos pendientes) con costo p por unidad faltante y año.
 *   Q* = √(2dK/h) · √((p+h)/p)     tamaño del pedido
 *   S* = √(2dK/h) · √(p/(p+h))     inventario máximo al llegar el pedido
 *   faltante máximo = Q* − S*
 *   CT = d·c + dK/Q + h·S²/(2Q) + p·(Q−S)²/(2Q)
 * Si p → ∞ el modelo vuelve al EOQ básico.
 */
function eoqFaltantes(datos) {
  const { d, K, c, i, p } = leerNumeros(datos, {
    ...REGLAS_BASE,
    p: { etiqueta: 'El costo de faltante p' },
  });
  const h = costoMantener(c, i);
  const base = Math.sqrt((2 * d * K) / h); // Q* del EOQ básico
  const Q = base * Math.sqrt((p + h) / p);
  const S = base * Math.sqrt(p / (p + h));
  const faltante = Q - S;

  const compra = d * c;
  const pedir = (d * K) / Q;
  const mantener = (h * S * S) / (2 * Q);
  const costoFaltante = (p * faltante * faltante) / (2 * Q);

  return {
    entrada: { d, K, c, i, p }, h, Q_basico: base, Q, S, faltante,
    N: d / Q,
    T: (Q / d) * DIAS_ANIO,
    t_con_inventario: (S / d) * DIAS_ANIO,       // días del ciclo con stock positivo
    t_con_faltante: (faltante / d) * DIAS_ANIO,  // días del ciclo con pedidos pendientes
    costos: { compra, pedir, mantener, faltante: costoFaltante, total: compra + pedir + mantener + costoFaltante },
    total_basico: costosEoq(base, { d, K, c, h }).total,
  };
}

// ---------- EOQ con producción gradual (reabastecimiento uniforme) ----------

/**
 * El lote llega a una tasa r mientras se sigue consumiendo a la tasa d (r > d).
 *   Q*   = √(2dK / (h·(1 − d/r)))
 *   Imax = Q·(1 − d/r)            el inventario nunca llega a Q porque se consume mientras llega
 *   CT   = d·c + dK/Q + h·Imax/2
 * Si r → ∞ el modelo vuelve al EOQ básico.
 */
function eoqProduccion(datos) {
  const { d, K, c, i, r } = leerNumeros(datos, {
    ...REGLAS_BASE,
    r: { etiqueta: 'La tasa de producción r' },
  });
  if (r <= d) throw new ErrorValidacion({ r: 'La tasa de producción r debe ser mayor que la demanda d.' });

  const h = costoMantener(c, i);
  const factor = 1 - d / r;
  const Q = Math.sqrt((2 * d * K) / (h * factor));
  const Imax = Q * factor;
  const compra = d * c;
  const pedir = (d * K) / Q;
  const mantener = (h * Imax) / 2;
  const Qbasico = Math.sqrt((2 * d * K) / h);

  return {
    entrada: { d, K, c, i, r }, h, Q, Imax,
    N: d / Q,
    T: (Q / d) * DIAS_ANIO,
    t_produccion: (Q / r) * DIAS_ANIO,           // días que tarda en llegar todo el lote
    costos: { compra, pedir, mantener, total: compra + pedir + mantener },
    Q_basico: Qbasico,
    total_basico: costosEoq(Qbasico, { d, K, c, h }).total,
  };
}

// ---------- Descuentos por cantidad ----------

/**
 * El precio unitario c_j depende de la cantidad pedida (rangos [mín_j, máx_j]).
 * Para cada rango:
 *   1) Q_j = √(2dK / (i·c_j))
 *   2) Si Q_j < mín_j se sube a mín_j; si Q_j > máx_j se baja a máx_j
 *      (como CT es convexa, el extremo más cercano es el mejor punto factible del rango).
 *   3) CT_j = d·c_j + (d/Q_j)·K + i·c_j·Q_j/2
 * Se elige el rango con el menor CT (incluye d·c_j, que cambia con el precio).
 */
function eoqDescuentos(datos) {
  const { d, K, i } = leerNumeros(datos, {
    d: REGLAS_BASE.d, K: REGLAS_BASE.K, i: REGLAS_BASE.i,
  });

  const crudos = Array.isArray(datos.rangos) ? datos.rangos : [];
  if (crudos.length === 0) throw new ErrorValidacion({ rangos: 'Ingresa al menos un rango de precios.' });
  if (crudos.length > 10) throw new ErrorValidacion({ rangos: 'Máximo 10 rangos.' });

  const rangos = crudos
    .map((r) => ({
      min: Number(r.min),
      max: r.max === '' || r.max == null ? null : Number(r.max), // null = sin límite superior
      c: Number(r.c),
    }))
    .sort((a, b) => a.min - b.min);

  rangos.forEach((r, k) => {
    const n = k + 1;
    if (!Number.isFinite(r.min) || r.min < 1)
      throw new ErrorValidacion({ rangos: `Rango ${n}: el mínimo debe ser al menos 1.` });
    if (r.max !== null && (!Number.isFinite(r.max) || r.max < r.min))
      throw new ErrorValidacion({ rangos: `Rango ${n}: el máximo debe ser mayor o igual al mínimo.` });
    if (r.max === null && k < rangos.length - 1)
      throw new ErrorValidacion({ rangos: `Rango ${n}: solo el último rango puede no tener máximo.` });
    if (!Number.isFinite(r.c) || r.c <= 0)
      throw new ErrorValidacion({ rangos: `Rango ${n}: el precio debe ser mayor a 0.` });
    if (k > 0 && r.min <= rangos[k - 1].max)
      throw new ErrorValidacion({ rangos: `Rango ${n}: se superpone con el rango anterior.` });
  });

  const filas = rangos.map((r) => {
    const h = costoMantener(r.c, i);
    const Qcalc = Math.sqrt((2 * d * K) / h);
    let Qaj = Qcalc;
    let ajuste = 'factible';
    if (Qcalc < r.min) { Qaj = r.min; ajuste = 'subido al mínimo'; }
    else if (r.max !== null && Qcalc > r.max) { Qaj = r.max; ajuste = 'bajado al máximo'; }
    const cst = costosEoq(Qaj, { d, K, c: r.c, h });
    return { ...r, h, Q_calculado: Qcalc, Q_ajustado: Qaj, ajuste, costos: cst };
  });

  let mejor = 0;
  filas.forEach((f, k) => { if (f.costos.total < filas[mejor].costos.total) mejor = k; });

  return { entrada: { d, K, i }, filas, mejor };
}

module.exports = {
  DIAS_ANIO, eoqBasico, analizarProducto, curvaCostos, eoqFaltantes, eoqProduccion, eoqDescuentos,
};
