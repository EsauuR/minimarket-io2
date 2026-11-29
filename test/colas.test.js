/**
 * Pruebas de Teoría de Colas.
 * Ejecutar: npm test
 *
 * Los servicios trabajan en horas (λ y μ en clientes/hora); W y Wq salen en horas.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { aprox } = require('./ayudas');
const { calcular } = require('../src/services/colas');

const enMinutos = (h) => h * 60;
const Pn = (r, n) => r.distribucion.lista.find((x) => x.n === n).p;
const sumaPn = (r) => r.distribucion.lista.reduce((s, x) => s + x.p, 0) + r.distribucion.resto;

describe('M/M/1 (λ = 10, μ = 15)', () => {
  const r = calcular({ lambda: 10, mu: 15, s: 1, K: null });

  test('detecta el modelo M/M/1', () => assert.equal(r.modelo, 'M/M/1'));
  test('P0 = 0,3333', () => aprox(r.P0, 0.3333, 'P0'));
  test('Lq = 1,333', () => aprox(r.Lq, 1.333, 'Lq'));
  test('W = 0,2 h = 12 min', () => {
    aprox(r.W, 0.2, 'W (h)');
    aprox(enMinutos(r.W), 12, 'W (min)');
  });
  test('Ley de Little: L = λW y Lq = λWq', () => {
    aprox(r.L, 10 * r.W, 'L = λW');
    aprox(r.Lq, 10 * r.Wq, 'Lq = λWq');
  });
  test('ΣPn = 1', () => aprox(sumaPn(r), 1, 'ΣPn'));
  test('ρ ≥ 1 → inestable', () => assert.equal(calcular({ lambda: 15, mu: 15, s: 1, K: null }).estable, false));
});

describe('M/M/2 (λ = 80, μ = 50)', () => {
  const r = calcular({ lambda: 80, mu: 50, s: 2, K: null });

  test('detecta el modelo M/M/s', () => assert.equal(r.modelo, 'M/M/s'));
  test('P0 = 0,1111', () => aprox(r.P0, 0.1111, 'P0'));
  test('Lq = 2,844', () => aprox(r.Lq, 2.844, 'Lq'));
  test('L = 4,444', () => aprox(r.L, 4.444, 'L'));
  test('ΣPn = 1', () => aprox(sumaPn(r), 1, 'ΣPn'));
});

describe('M/M/4 (λ = 72, μ = 30)', () => {
  const r = calcular({ lambda: 72, mu: 30, s: 4, K: null });

  test('P0 = 0,0831', () => aprox(r.P0, 0.0831, 'P0'));
  test('Lq = 0,4306', () => aprox(r.Lq, 0.4306, 'Lq'));
  test('Wq ≈ 0,359 min', () => aprox(enMinutos(r.Wq), 0.359, 'Wq (min)'));
  test('W = Wq + 1/μ', () => aprox(r.W, r.Wq + 1 / 30, 'W'));
});

describe('M/M/1/K (λ = 16, μ = 20, K = 10)', () => {
  const r = calcular({ lambda: 16, mu: 20, s: 1, K: 10 });

  test('detecta el modelo M/M/1/K', () => assert.equal(r.modelo, 'M/M/1/K'));
  test('P0 = 0,2188', () => aprox(r.P0, 0.2188, 'P0'));
  test('P10 = 0,0235', () => aprox(Pn(r, 10), 0.0235, 'P10'));
  test('Ls = 2,9663', () => aprox(r.L, 2.9663, 'Ls'));
  test('Lq = 2,1851', () => aprox(r.Lq, 2.1851, 'Lq'));
  test('Ws ≈ 11,39 min', () => aprox(enMinutos(r.W), 11.39, 'Ws (min)'));
  test('λ̄ = λ(1 − PK)', () => aprox(r.lambda_efectiva, 16 * (1 - Pn(r, 10)), 'λ̄'));
  test('ΣPn = 1', () => aprox(sumaPn(r), 1, 'ΣPn'));

  test('ρ = 1 usa P0 = 1/(K+1)', () => {
    const r1 = calcular({ lambda: 20, mu: 20, s: 1, K: 4 });
    aprox(r1.P0, 0.2, 'P0 (ρ=1)');
    aprox(r1.L, 2, 'L = K/2');
  });

  test('coincide con el método general M/M/s/K con s = 1', () => {
    // M/M/s/K por normalización (fórmula general) con s = 1 debe dar lo mismo que la fórmula cerrada
    const a = 16 / 20;
    const pesos = Array.from({ length: 11 }, (_, n) => a ** n);
    const total = pesos.reduce((x, y) => x + y, 0);
    aprox(r.P0, pesos[0] / total, 'P0 general');
  });
});

describe('M/M/2/5 (λ = 15, μ = 15)', () => {
  const r = calcular({ lambda: 15, mu: 15, s: 2, K: 5 });

  test('detecta el modelo M/M/s/K', () => assert.equal(r.modelo, 'M/M/s/K'));
  test('P0 = 0,3404', () => aprox(r.P0, 0.3404, 'P0'));
  test('P5 = 0,0213', () => aprox(Pn(r, 5), 0.0213, 'P5'));
  test('Lq = 0,234', () => aprox(r.Lq, 0.234, 'Lq'));
  test('L = 1,213', () => aprox(r.L, 1.213, 'L'));
  test('ΣPn = 1', () => aprox(sumaPn(r), 1, 'ΣPn'));

  test('con K muy grande coincide con M/M/s', () => {
    const finito = calcular({ lambda: 25, mu: 15, s: 2, K: 500 });
    const infinito = calcular({ lambda: 25, mu: 15, s: 2, K: null });
    aprox(finito.Lq, infinito.Lq, 'Lq');
    aprox(finito.P0, infinito.P0, 'P0');
  });
});
