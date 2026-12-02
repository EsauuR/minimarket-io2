/**
 * Pruebas de Teoría de Inventarios (notación Hillier-Lieberman).
 * Ejecutar: npm test
 *
 * Nota: los servicios reciben c (costo unitario) e i (% anual) y calculan h = (i/100)·c.
 * Cuando el caso da h directamente, se usa c = h e i = 100, que da exactamente ese h.
 */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { aprox, redondeaA } = require('./ayudas');
const inv = require('../src/services/inventarios');

const conH = (h) => ({ c: h, i: 100 });

describe('EOQ básico', () => {
  const r = inv.eoqBasico({ d: 600, K: 60, ...conH(20) });

  test('d=600, K=60, h=20 → Q* = 60', () => aprox(r.Q, 60, 'Q*'));
  test('costo de pedir = 600', () => aprox(r.costos.pedir, 600, 'costo pedir'));
  test('costo de mantener = 600', () => aprox(r.costos.mantener, 600, 'costo mantener'));
  test('h = i·c = 20', () => aprox(r.h, 20, 'h'));

  test('N = d/Q*, T = Q*/d·365 y R = d/365·L', () => {
    const r2 = inv.eoqBasico({ d: 600, K: 60, ...conH(20), L: 5 });
    aprox(r2.N, 10, 'N');
    aprox(r2.T, 36.5, 'T (días)');
    aprox(r2.R, (600 / 365) * 5, 'R');
  });

  test('Q* minimiza el costo total (CT(Q*) ≤ CT(Q*±10 %))', () => {
    const p = { d: 600, K: 60, c: 20, h: 20 };
    const ct = (Q) => p.d * p.c + (p.d / Q) * p.K + (p.h * Q) / 2;
    assert.ok(ct(r.Q) <= ct(r.Q * 1.1) && ct(r.Q) <= ct(r.Q * 0.9));
  });
});

describe('Precio de venta y cálculos de inventario', () => {
  test('EOQ, costos, punto de reorden y alerta dependen del costo unitario, no del precio de venta', () => {
    const producto = {
      id: 1,
      nombre: 'Producto de prueba',
      stock_actual: 10,
      costo_pedido: 25,
      costo_unitario: 10,
      porcentaje_mantener: 20,
      demanda_anual: 365,
      tiempo_entrega_dias: 10,
    };
    const conPrecioBajo = inv.analizarProducto({ ...producto, precio_venta: 11 });
    const conPrecioAlto = inv.analizarProducto({ ...producto, precio_venta: 100 });

    assert.deepEqual(conPrecioAlto.eoq, conPrecioBajo.eoq);
    assert.equal(conPrecioBajo.eoq.R, 10);
    assert.equal(conPrecioBajo.eoq.costos.compra, 3650);
    assert.equal(conPrecioBajo.pedir_ya, true);
    assert.equal(conPrecioAlto.pedir_ya, conPrecioBajo.pedir_ya);
  });
});

describe('EOQ con faltantes planeados', () => {
  const r = inv.eoqFaltantes({ d: 12000, K: 70, ...conH(9.5), p: 11 });

  test('Q* ≈ 574,1', () => redondeaA(r.Q, 574.1, 1, 'Q*'));
  test('S* ≈ 308,0', () => redondeaA(r.S, 308.0, 1, 'S*'));
  test('faltante máximo ≈ 266,0', () => redondeaA(r.faltante, 266.0, 1, 'Q* − S*'));
  test('faltante máximo = Q* − S*', () => aprox(r.faltante, r.Q - r.S, 'Q* − S*'));

  test('con p → ∞ tiende al EOQ básico', () => {
    const casiSinFaltantes = inv.eoqFaltantes({ d: 12000, K: 70, ...conH(9.5), p: 1e9 });
    aprox(casiSinFaltantes.Q, casiSinFaltantes.Q_basico, 'Q* (p→∞)');
  });
});

describe('EOQ con producción gradual', () => {
  const r = inv.eoqProduccion({ d: 7200, K: 150, ...conH(2.61), r: 25000 });

  test('d=7200, K=150, h=2,61, r=25000 → Q* ≈ 1078,12', () => aprox(r.Q, 1078.12, 'Q*'));
  test('Imax = Q*(1 − d/r)', () => aprox(r.Imax, r.Q * (1 - 7200 / 25000), 'Imax'));

  test('rechaza r ≤ d', () => {
    assert.throws(
      () => inv.eoqProduccion({ d: 7200, K: 150, ...conH(2.61), r: 7000 }),
      (err) => err.status === 400 && /mayor que la demanda/.test(err.errores.r),
    );
  });
});

describe('Descuentos por cantidad', () => {
  const r = inv.eoqDescuentos({
    d: 5000, K: 150,
    i: 30, // i = 0,30 → se ingresa en porcentaje
    rangos: [
      { min: 1, max: 1999, c: 120 },
      { min: 2000, max: 3000, c: 115 },
      { min: 3001, max: '', c: 110 },
    ],
  });
  const mejor = r.filas[r.mejor];

  test('el óptimo es el tercer rango (c = 110)', () => assert.equal(mejor.c, 110));
  test('Q óptimo = 3001 (Q calculado subido al mínimo del rango)', () => {
    aprox(mejor.Q_ajustado, 3001, 'Q ajustado');
    assert.equal(mejor.ajuste, 'subido al mínimo');
  });
  test('CT óptimo ≈ 599 766,42', () => aprox(mejor.costos.total, 599766.42, 'CT'));

  test('el óptimo tiene el CT más bajo de todos los rangos', () => {
    for (const f of r.filas) assert.ok(mejor.costos.total <= f.costos.total);
  });

  test('rechaza rangos superpuestos', () => {
    assert.throws(() => inv.eoqDescuentos({
      d: 5000, K: 150, i: 30, rangos: [{ min: 1, max: 2500, c: 120 }, { min: 2000, max: '', c: 115 }],
    }), (err) => err.status === 400 && /superpone/.test(err.errores.rangos));
  });
});
