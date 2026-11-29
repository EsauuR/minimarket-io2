const assert = require('node:assert/strict');

const TOL = 0.01;

/** |actual − esperado| ≤ tol (por defecto ±0,01). */
function aprox(actual, esperado, etiqueta, tol = TOL) {
  assert.ok(Number.isFinite(actual), `${etiqueta}: el resultado no es un número (${actual})`);
  assert.ok(
    Math.abs(actual - esperado) <= tol,
    `${etiqueta}: se obtuvo ${actual.toFixed(6)}, se esperaba ${esperado} ± ${tol}`,
  );
}

/**
 * Para valores dados como «≈» con menos decimales (p. ej. ≈574,1):
 * el resultado redondeado a esa misma cantidad de decimales debe ser igual.
 */
function redondeaA(actual, esperado, decimales, etiqueta) {
  const r = Number(actual.toFixed(decimales));
  assert.equal(r, esperado, `${etiqueta}: ${actual.toFixed(6)} redondeado a ${decimales} decimal(es) es ${r}, se esperaba ≈${esperado}`);
}

module.exports = { aprox, redondeaA };
