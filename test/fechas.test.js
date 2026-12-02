/**
 * Pruebas del conteo de días de la semana usado para λ por «día y hora».
 * Ejecutar: npm test
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { contarDiaSemana } = require('../src/fechas');

describe('contarDiaSemana', () => {
  // 2026-11-01 es domingo; noviembre 2026 tiene 30 días → 5 domingos y 5 lunes, 4 de los demás
  test('noviembre 2026: 5 domingos', () => assert.equal(contarDiaSemana('2026-11-01', '2026-11-30', 0), 5));
  test('noviembre 2026: 5 lunes', () => assert.equal(contarDiaSemana('2026-11-01', '2026-11-30', 1), 5));
  test('noviembre 2026: 4 sábados', () => assert.equal(contarDiaSemana('2026-11-01', '2026-11-30', 6), 4));
  test('los 7 días suman el total del período', () => {
    const total = [0, 1, 2, 3, 4, 5, 6].reduce((s, d) => s + contarDiaSemana('2026-11-01', '2026-11-30', d), 0);
    assert.equal(total, 30);
  });
  test('un solo día', () => {
    assert.equal(contarDiaSemana('2026-12-01', '2026-12-01', 2), 1); // martes
    assert.equal(contarDiaSemana('2026-12-01', '2026-12-01', 3), 0);
  });
});
