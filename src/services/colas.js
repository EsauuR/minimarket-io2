/**
 * Teoría de Colas — atención en cajas
 *
 *   λ = tasa de llegadas (clientes/hora)
 *   μ = tasa de servicio por caja = 60 / tiempo medio de atención (clientes/hora)
 *   s = número de cajas (servidores)
 *   K = capacidad máxima del sistema (en fila + en atención). null = infinita
 *
 * Modelos: M/M/1, M/M/s, M/M/1/K, M/M/s/K. Tiempos W y Wq en HORAS (el frontend los pasa a minutos).
 */
const { ErrorValidacion } = require('../errores');

const S_MAX = 20;
const K_MAX = 1000;

// ---------- Validación ----------
function leerEntrada(d) {
  const errores = {};
  const num = (v) => (v === '' || v == null ? NaN : Number(v));
  const lambda = num(d.lambda);
  const tiempo = num(d.tiempo_atencion_min);
  const s = num(d.num_cajas);
  const K = d.capacidad_maxima === '' || d.capacidad_maxima == null ? null : num(d.capacidad_maxima);

  if (!Number.isFinite(lambda) || lambda <= 0 || lambda > 100000)
    errores.lambda = 'λ debe ser mayor a 0 (clientes por hora).';
  if (!Number.isFinite(tiempo) || tiempo <= 0 || tiempo > 1440)
    errores.tiempo_atencion_min = 'El tiempo de atención debe ser mayor a 0 minutos.';
  if (!Number.isInteger(s) || s < 1 || s > S_MAX)
    errores.num_cajas = `El número de cajas debe ser un entero entre 1 y ${S_MAX}.`;
  if (K !== null) {
    if (!Number.isInteger(K) || K < 1 || K > K_MAX)
      errores.capacidad_maxima = `K debe ser un entero entre 1 y ${K_MAX} (o vacío = sin límite).`;
    else if (Number.isInteger(s) && K < s)
      errores.capacidad_maxima = 'K debe ser mayor o igual al número de cajas s.';
  }
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);
  return { lambda, tiempo, mu: 60 / tiempo, s, K };
}

function leerCostos(d) {
  const cs = Number(d.costo_cajero_hora);
  const cw = Number(d.costo_espera_cliente_hora);
  const errores = {};
  if (!Number.isFinite(cs) || cs < 0) errores.costo_cajero_hora = 'El costo del cajero debe ser ≥ 0.';
  if (!Number.isFinite(cw) || cw < 0) errores.costo_espera_cliente_hora = 'El costo de espera debe ser ≥ 0.';
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);
  return { cs, cw };
}

/** Detección automática del modelo según s (cajas) y K (capacidad; null = infinita). */
const nombreModelo = (s, K) => (K === null ? (s === 1 ? 'M/M/1' : 'M/M/s') : (s === 1 ? 'M/M/1/K' : 'M/M/s/K'));

/**
 * Distribución Pn para modelos sin límite de capacidad.
 * Usa la recurrencia P_n = P_{n−1} · (λ/μ) / min(n, s), equivalente a:
 *   n ≤ s → (λ/μ)^n / n! · P0        n > s → (λ/μ)^n / (s!·s^(n−s)) · P0
 * Como la lista es infinita, se corta cuando la probabilidad acumulada llega al 99,5 %;
 * «resto» es la probabilidad que queda fuera de la tabla.
 */
function distribucionInfinita(P0, a, s) {
  const lista = [];
  let p = P0;
  let acum = 0;
  for (let n = 0; n <= 80; n++) {
    if (n > 0) p *= a / Math.min(n, s);          // P_n = P_{n−1} · (λ/μ) / min(n, s)
    lista.push({ n, p });
    acum += p;
    if (n >= s + 4 && acum >= 0.995) break;
  }
  return { lista, resto: Math.max(0, 1 - acum) };
}

// ---------- M/M/1 ----------

/**
 * Una caja, capacidad ilimitada. Estable solo si ρ = λ/μ < 1.
 *   P0 = 1 − ρ          Pn = (1 − ρ)·ρ^n
 *   L  = λ/(μ − λ)      Lq = λ²/(μ(μ − λ))
 *   W  = 1/(μ − λ)      Wq = λ/(μ(μ − λ))
 */
function mm1({ lambda, mu }) {
  const rho = lambda / mu;
  if (rho >= 1) return { estable: false, rho, a: rho };
  return {
    estable: true, rho, a: rho,
    P0: 1 - rho,
    L: lambda / (mu - lambda),
    Lq: (lambda * lambda) / (mu * (mu - lambda)),
    W: 1 / (mu - lambda),
    Wq: lambda / (mu * (mu - lambda)),
    lambda_efectiva: lambda,
    prob_esperar: rho,                            // P(n ≥ 1)
    distribucion: distribucionInfinita(1 - rho, rho, 1),
  };
}

// ---------- M/M/s ----------

/**
 * s cajas en paralelo con una sola fila, capacidad ilimitada. Estable si ρ = λ/(sμ) < 1.
 *   P0 = [ Σ_{n=0}^{s−1} (λ/μ)^n/n!  +  (λ/μ)^s / (s!(1 − ρ)) ]^(−1)
 *   Lq = P0·(λ/μ)^s·ρ / (s!(1 − ρ)²)
 *   L  = Lq + λ/μ      Wq = Lq/λ      W = Wq + 1/μ
 *   Pw = P0·(λ/μ)^s / (s!(1 − ρ))   (Erlang C: probabilidad de tener que esperar)
 * Los términos (λ/μ)^n/n! se calculan multiplicando uno a uno para no desbordar con factoriales grandes.
 */
function mms({ lambda, mu, s }) {
  const a = lambda / mu;
  const rho = a / s;
  if (rho >= 1) return { estable: false, rho, a };

  let termino = 1;                                // a^n / n!
  let suma = 0;
  for (let n = 0; n < s; n++) { suma += termino; termino *= a / (n + 1); }
  const terminoS = termino;                       // a^s / s!
  const P0 = 1 / (suma + terminoS / (1 - rho));
  const Lq = (P0 * terminoS * rho) / ((1 - rho) ** 2);
  const L = Lq + a;
  const Wq = Lq / lambda;
  const W = Wq + 1 / mu;

  return {
    estable: true, rho, a, P0, L, Lq, W, Wq,
    lambda_efectiva: lambda,
    prob_esperar: (P0 * terminoS) / (1 - rho),    // fórmula de Erlang C
    suma_P0: suma, termino_s: terminoS,
    distribucion: distribucionInfinita(P0, a, s),
  };
}

// ---------- M/M/s/K ----------

/**
 * s cajas y como máximo K clientes en el sistema; si está lleno, el cliente se va.
 * Siempre es estable (la fila no puede crecer más allá de K − s).
 *   Pn sin normalizar: n ≤ s → (λ/μ)^n/n!     s < n ≤ K → (λ/μ)^n/(s!·s^(n−s))
 *   Se normaliza para que ΣPn = 1 (eso da P0).
 *   L  = Σ n·Pn          Lq = Σ_{n>s} (n − s)·Pn
 *   λ̄ = λ(1 − P_K)      (tasa de los clientes que sí entran)
 *   W  = L/λ̄            Wq = Lq/λ̄
 * Los pesos se calculan en logaritmos para evitar desbordes con K grande.
 * También sirve de respaldo numérico para M/M/1/K (s = 1).
 */
function mmsk({ lambda, mu, s, K }) {
  const a = lambda / mu;
  // log de los pesos sin normalizar: n ≤ s → a^n/n! ; n > s → a^n/(s!·s^(n−s))
  const logW = [0];
  for (let n = 1; n <= K; n++) logW.push(logW[n - 1] + Math.log(a) - Math.log(Math.min(n, s)));
  const max = Math.max(...logW);
  const pesos = logW.map((l) => Math.exp(l - max));
  const total = pesos.reduce((x, y) => x + y, 0);
  const P = pesos.map((w) => w / total);

  const P0 = P[0];
  const PK = P[K];
  let L = 0;
  let Lq = 0;
  let esperan = 0;
  P.forEach((p, n) => {
    L += n * p;
    if (n > s) Lq += (n - s) * p;
    if (n >= s && n < K) esperan += p;
  });
  const lambdaEf = lambda * (1 - PK);

  return {
    estable: true, rho: a / s, a, P0, L, Lq,
    W: L / lambdaEf,
    Wq: Lq / lambdaEf,
    lambda_efectiva: lambdaEf,
    PK,
    perdidos_hora: lambda * PK,
    utilizacion: lambdaEf / (s * mu),
    prob_esperar: esperan / (1 - PK),             // de los que entran, cuántos hacen fila
    distribucion: { lista: P.map((p, n) => ({ n, p })), resto: 0 },
  };
}

// ---------- M/M/1/K ----------

/**
 * Una caja y como máximo K clientes. Con ρ = λ/μ (puede ser ≥ 1):
 *   P0 = (1 − ρ)/(1 − ρ^(K+1))        (si ρ = 1: P0 = 1/(K+1))
 *   Pn = P0·ρ^n
 *   L  = ρ/(1 − ρ) − (K+1)·ρ^(K+1)/(1 − ρ^(K+1))   (si ρ = 1: L = K/2)
 *   Lq = L − (1 − P0)
 *   λ̄ = λ(1 − P_K)      W = L/λ̄      Wq = Lq/λ̄
 */
function mm1k({ lambda, mu, K }) {
  const rho = lambda / mu;
  let P0;
  let L;
  let pn;
  if (Math.abs(rho - 1) < 1e-9) {
    P0 = 1 / (K + 1);
    L = K / 2;
    pn = () => 1 / (K + 1);
  } else {
    const rK1 = rho ** (K + 1);
    P0 = (1 - rho) / (1 - rK1);
    L = rho / (1 - rho) - ((K + 1) * rK1) / (1 - rK1);
    pn = (n) => P0 * rho ** n;
  }
  // Con ρ muy grande y K grande, ρ^(K+1) desborda: se usa el método general (mismo resultado)
  if (![P0, L, pn(K)].every(Number.isFinite)) return mmsk({ lambda, mu, s: 1, K });

  const PK = pn(K);
  const Lq = L - (1 - P0);
  const lambdaEf = lambda * (1 - PK);
  const lista = [];
  for (let n = 0; n <= K; n++) lista.push({ n, p: pn(n) });

  return {
    estable: true, rho, a: rho, P0, L, Lq,
    W: L / lambdaEf,
    Wq: Lq / lambdaEf,
    lambda_efectiva: lambdaEf,
    PK,
    perdidos_hora: lambda * PK,
    utilizacion: lambdaEf / mu,
    prob_esperar: (1 - P0 - PK) / (1 - PK),
    distribucion: { lista, resto: 0 },
  };
}

// ---------- Análisis ----------

/** Detecta el modelo y aplica sus fórmulas. e = { lambda, mu, s, K }. */
function calcular(e) {
  const modelo = nombreModelo(e.s, e.K);
  const r = { 'M/M/1': mm1, 'M/M/s': mms, 'M/M/1/K': mm1k, 'M/M/s/K': mmsk }[modelo](e);
  return { modelo, ...r };
}

/** Costo total por hora: CT = s·Cs (cajeros) + L·Cw (clientes en el sistema). */
function costoHora(s, L, { cs, cw }) {
  return { cajeros: s * cs, espera: L * cw, total: s * cs + L * cw };
}

/**
 * Optimización del número de cajas: evalúa s = 1..sMax con el mismo λ, μ y K
 * y elige la configuración estable con menor costo total por hora.
 * Las filas inestables (ρ ≥ 1) o con K < s se marcan como no válidas.
 */
function optimizar(e, costos, sMax = 6) {
  const filas = [];
  for (let s = 1; s <= sMax; s++) {
    if (e.K !== null && e.K < s) {
      filas.push({ s, modelo: nombreModelo(s, e.K), valido: false, motivo: 'K < s' });
      continue;
    }
    const r = calcular({ ...e, s });
    if (!r.estable) {
      filas.push({ s, modelo: r.modelo, valido: false, motivo: 'Inestable (ρ ≥ 1)', rho: r.rho });
      continue;
    }
    filas.push({
      s, modelo: r.modelo, valido: true,
      rho: r.rho, P0: r.P0, L: r.L, Lq: r.Lq, W: r.W, Wq: r.Wq,
      PK: r.PK ?? null,
      costo: costoHora(s, r.L, costos),
    });
  }
  const validas = filas.filter((f) => f.valido);
  const optima = validas.length
    ? validas.reduce((m, f) => (f.costo.total < m.costo.total - 1e-9 ? f : m))
    : null;
  return { filas, s_optimo: optima?.s ?? null, s_max: sMax };
}

/** Punto de entrada de la API: valida, calcula el modelo detectado y la tabla de optimización. */
function analizar(datos) {
  const e = leerEntrada(datos);
  const costos = leerCostos(datos);
  const r = calcular(e);
  return {
    entrada: { ...e, a: e.lambda / e.mu, ...costos },
    analisis: { ...r, costo: r.estable ? costoHora(e.s, r.L, costos) : null },
    optimizacion: optimizar(e, costos),
  };
}

module.exports = { analizar, leerEntrada, leerCostos, calcular, optimizar };
