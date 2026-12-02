/**
 * Pruebas para la matriz de decisiones de compra.
 * Ejecutar: npm test
 */
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const directorioTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'minimarket-decisiones-'));
process.env.DB_PATH = path.join(directorioTemporal, 'test.db');
const { db, crearTablas } = require('../src/db/database');
crearTablas();

db.prepare(`
  INSERT INTO productos (nombre, categoria, stock_actual, costo_unitario, precio_venta, costo_pedido,
                         porcentaje_mantener, tiempo_entrega_dias, demanda_anual)
  VALUES ('Producto de prueba', 'Pruebas', 2, 10, 15, 5, 20, 2, 1200)
`).run();

const { calcular } = require('../src/services/decisiones');

after(() => {
  db.close();
  fs.rmSync(directorioTemporal, { recursive: true, force: true });
});

describe('Matriz de decisiones de compra', () => {
  test('calcula ventas, resultado de caja, sobrantes y demanda no atendida', () => {
    const resultado = calcular({
      producto_id: 1,
      horizonte_dias: 30,
      demandas: [8, 10, 12],
      pedidos: [5, 10, 15],
    });
    const pago = resultado.filas[0].pagos[0];

    assert.equal(pago.vendidas, 7);
    assert.equal(pago.sobrantes, 0);
    assert.equal(pago.demanda_no_atendida, 1);
    assert.equal(pago.ingresos, 105);
    assert.equal(pago.costo_pedido, 50);
    assert.equal(pago.resultado_caja, 55);
  });

  test('recomienda alternativas optimista, prudente y equilibrada', () => {
    const resultado = calcular({
      producto_id: 1,
      horizonte_dias: 30,
      demandas: [8, 10, 12],
      pedidos: [5, 10, 15],
    });

    assert.deepEqual(resultado.recomendaciones, {
      optimista: 10,
      prudente: 5,
      equilibrada: 5,
      hurwicz: 5,
      savage: 5,
      vme: 5,
    });
    assert.equal(resultado.coeficiente_optimismo, 0.5);
    assert.deepEqual(
      resultado.escenarios.map((escenario) => escenario.probabilidad),
      [100 / 3, 100 / 3, 100 / 3],
    );
  });

  test('calcula el VME con las probabilidades elegidas y selecciona el pedido de mayor valor esperado', () => {
    const resultado = calcular({
      producto_id: 1,
      horizonte_dias: 30,
      demandas: [8, 10, 12],
      pedidos: [5, 10, 15],
      probabilidades: [0, 100, 0],
    });

    assert.deepEqual(resultado.filas.map((fila) => fila.vme), [55, 50, 0]);
    assert.equal(resultado.recomendaciones.vme, 5);
    assert.deepEqual(resultado.escenarios.map((escenario) => escenario.probabilidad), [0, 100, 0]);
  });

  test('calcula Hurwicz con el coeficiente de optimismo elegido', () => {
    const resultado = calcular({
      producto_id: 1,
      horizonte_dias: 30,
      demandas: [8, 10, 12],
      pedidos: [5, 10, 15],
      coeficiente_optimismo: 0.8,
    });

    assert.deepEqual(resultado.filas.map((fila) => fila.hurwicz), [55, 68, 18]);
    assert.equal(resultado.recomendaciones.hurwicz, 10);
    assert.equal(resultado.coeficiente_optimismo, 0.8);
  });

  test('calcula la matriz de arrepentimientos y recomienda Savage', () => {
    const resultado = calcular({
      producto_id: 1,
      horizonte_dias: 30,
      demandas: [8, 10, 12],
      pedidos: [5, 10, 15],
    });

    assert.deepEqual(resultado.filas.map((fila) => fila.arrepentimientos), [
      [0, 0, 25],
      [35, 5, 0],
      [85, 55, 50],
    ]);
    assert.deepEqual(resultado.filas.map((fila) => fila.maximo_arrepentimiento), [25, 35, 85]);
    assert.equal(resultado.recomendaciones.savage, 5);
  });

  test('rechaza entradas fuera de rango y producto inexistente', () => {
    assert.throws(
      () => calcular({ producto_id: 1, horizonte_dias: 0, demandas: [1, 2, 3], pedidos: [1, 2, 3] }),
      (error) => error.status === 400 && Boolean(error.errores.horizonte_dias),
    );
    assert.throws(
      () => calcular({ producto_id: 99, horizonte_dias: 30, demandas: [1, 2, 3], pedidos: [1, 2, 3] }),
      (error) => error.status === 404,
    );
    assert.throws(
      () => calcular({
        producto_id: 1,
        horizonte_dias: 30,
        demandas: [1, 2, 3],
        pedidos: [1, 2, 3],
        probabilidades: [30, 30, 30],
      }),
      (error) => error.status === 400 && Boolean(error.errores.probabilidades),
    );
    assert.throws(
      () => calcular({
        producto_id: 1,
        horizonte_dias: 30,
        demandas: [1, 2, 3],
        pedidos: [1, 2, 3],
        coeficiente_optimismo: 1.1,
      }),
      (error) => error.status === 400 && Boolean(error.errores.coeficiente_optimismo),
    );
  });
});
