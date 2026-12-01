/**
 * Pruebas de precios de venta, migración y snapshots históricos.
 * Ejecutar: npm test
 */
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const directorioTemporal = fs.mkdtempSync(path.join(os.tmpdir(), 'minimarket-precios-'));
process.env.DB_PATH = path.join(directorioTemporal, 'test.db');

const { db, crearTablas } = require('../src/db/database');

db.exec(`
  CREATE TABLE productos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    categoria TEXT NOT NULL,
    stock_actual INTEGER NOT NULL DEFAULT 0,
    costo_unitario REAL NOT NULL,
    costo_pedido REAL NOT NULL,
    porcentaje_mantener REAL NOT NULL,
    tiempo_entrega_dias REAL NOT NULL,
    demanda_anual REAL NOT NULL
  );
  CREATE TABLE ventas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    cantidad INTEGER NOT NULL,
    fecha_hora TEXT NOT NULL
  );
  INSERT INTO productos (nombre, categoria, stock_actual, costo_unitario, costo_pedido,
                         porcentaje_mantener, tiempo_entrega_dias, demanda_anual)
  VALUES ('Producto legado', 'Pruebas', 20, 10, 5, 20, 2, 100);
  INSERT INTO ventas (producto_id, cantidad, fecha_hora)
  VALUES (1, 2, '2026-01-01 10:00:00');
`);

crearTablas();

const productos = require('../src/services/productos');
const ventas = require('../src/services/ventas');
const { resumen: resumenDashboard } = require('../src/services/dashboard');
const { sembrarDatos } = require('../src/db/seed');

after(() => {
  db.close();
  fs.rmSync(directorioTemporal, { recursive: true, force: true });
});

describe('Precio de venta', () => {
  test('migra una base existente solo una vez y conserva sus productos y ventas', () => {
    crearTablas();
    const columnasProductos = db.prepare('PRAGMA table_info(productos)').all().map((c) => c.name);
    const columnasVentas = db.prepare('PRAGMA table_info(ventas)').all().map((c) => c.name);

    assert.equal(columnasProductos.filter((c) => c === 'precio_venta').length, 1);
    assert.equal(columnasVentas.filter((c) => c === 'precio_unitario').length, 1);
    assert.equal(db.prepare('SELECT precio_venta FROM productos WHERE id = 1').get().precio_venta, 10);
    assert.equal(db.prepare('SELECT precio_unitario FROM ventas WHERE id = 1').get().precio_unitario, null);
  });

  test('valida precio mayor o igual al costo al crear y actualizar productos', () => {
    const datos = {
      nombre: 'Producto nuevo',
      categoria: 'Pruebas',
      stock_actual: 8,
      costo_unitario: 10,
      precio_venta: 9,
      costo_pedido: 5,
      porcentaje_mantener: 20,
      tiempo_entrega_dias: 2,
      demanda_anual: 100,
    };

    assert.throws(
      () => productos.crear(datos),
      (err) => err.errores.precio_venta === 'El precio de venta debe ser mayor o igual al costo unitario.',
    );

    const creado = productos.crear({ ...datos, precio_venta: 12 });
    assert.equal(creado.precio_venta, 12);
    const alCosto = productos.crear({ ...datos, nombre: 'Producto sin margen', precio_venta: 10 });
    assert.equal(alCosto.precio_venta, 10);
    assert.throws(
      () => productos.actualizar(creado.id, { ...datos, precio_venta: 9 }),
      (err) => err.errores.precio_venta === 'El precio de venta debe ser mayor o igual al costo unitario.',
    );
  });

  test('guarda el precio vigente en la venta y usa el precio actual para ventas antiguas', () => {
    db.prepare('UPDATE productos SET precio_venta = 15 WHERE id = 1').run();
    const registrada = ventas.registrar({ producto_id: 1, cantidad: 3 }).venta;

    assert.equal(registrada.precio_unitario, 15);
    assert.equal(registrada.importe, 45);

    db.prepare('UPDATE productos SET precio_venta = 20 WHERE id = 1').run();
    const historial = ventas.listar({}).ventas;
    const legado = historial.find((v) => v.id === 1);
    const nueva = historial.find((v) => v.id === registrada.id);

    assert.equal(legado.precio_unitario, 20);
    assert.equal(legado.importe, 40);
    assert.equal(nueva.precio_unitario, 15);
    assert.equal(nueva.importe, 45);
    assert.equal(ventas.listar({}).resumen.importe, 85);
  });

  test('seed carga precios de venta y snapshots en las 300 ventas de ejemplo', () => {
    sembrarDatos(db, { forzar: true });
    const conteos = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM productos) AS productos,
        (SELECT COUNT(*) FROM ventas) AS ventas,
        (SELECT COUNT(*) FROM ventas WHERE precio_unitario IS NULL) AS ventas_sin_precio,
        (SELECT COUNT(*) FROM ventas v JOIN productos p ON p.id = v.producto_id
          WHERE v.precio_unitario != p.precio_venta) AS precios_distintos
    `).get();

    assert.equal(conteos.productos, 10);
    assert.equal(conteos.ventas, 300);
    assert.equal(conteos.ventas_sin_precio, 0);
    assert.equal(conteos.precios_distintos, 0);
  });

  test('dashboard suma importes a precio de venta, no al costo', () => {
    const resumen = resumenDashboard();
    const { hoy } = db.prepare("SELECT date('now', 'localtime') AS hoy").get();
    const filas = db.prepare(`
      SELECT v.producto_id, v.cantidad, v.precio_unitario, p.costo_unitario
      FROM ventas v JOIN productos p ON p.id = v.producto_id
      WHERE date(v.fecha_hora) BETWEEN date(@hoy, '-6 days') AND @hoy
    `).all({ hoy });
    const importeVenta = filas.reduce((suma, v) => suma + v.cantidad * v.precio_unitario, 0);
    const importeCosto = filas.reduce((suma, v) => suma + v.cantidad * v.costo_unitario, 0);

    assert.notEqual(importeVenta, importeCosto);
    assert.ok(Math.abs(resumen.ventas.semana.importe - Math.round(importeVenta * 100) / 100) < 0.01);
  });
});
