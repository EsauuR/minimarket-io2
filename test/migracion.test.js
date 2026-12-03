/**
 * Migración de bases antiguas: «ventas» con una fila por producto y productos sin precio_venta.
 * Ejecutar: npm test
 */
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'minimarket-migra-'));
const ARCHIVO = path.join(DIR, 'antigua.db');

// Base con el esquema anterior
const vieja = new Database(ARCHIVO);
vieja.exec(`
  CREATE TABLE productos (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, categoria TEXT NOT NULL,
    stock_actual INTEGER NOT NULL DEFAULT 0, costo_unitario REAL NOT NULL, costo_pedido REAL NOT NULL,
    porcentaje_mantener REAL NOT NULL, tiempo_entrega_dias REAL NOT NULL, demanda_anual REAL NOT NULL);
  CREATE TABLE ventas (id INTEGER PRIMARY KEY AUTOINCREMENT, producto_id INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    cantidad INTEGER NOT NULL, fecha_hora TEXT NOT NULL);
  CREATE INDEX idx_ventas_fecha ON ventas(fecha_hora);
  CREATE INDEX idx_ventas_producto ON ventas(producto_id);
  INSERT INTO productos VALUES (1, 'Arroz', 'Abarrotes', 50, 10, 60, 20, 3, 3600);
  INSERT INTO ventas (producto_id, cantidad, fecha_hora) VALUES (1, 2, '2026-11-20 12:10:00'), (1, 1, '2026-11-20 12:40:00');
`);
vieja.close();

process.env.DB_PATH = ARCHIVO;
const { db, crearTablas } = require('../src/db/database');

after(() => { db.close(); fs.rmSync(DIR, { recursive: true, force: true }); });

test('migra ventas antiguas como tickets de un solo producto sin perder datos', () => {
  crearTablas();
  crearTablas(); // segunda vez: no hace nada
  const p = db.prepare('SELECT * FROM productos WHERE id = 1').get();
  assert.equal(p.precio_venta, 10, 'el precio faltante se inicializa al costo existente');
  const ventas = db.prepare('SELECT * FROM ventas ORDER BY id').all();
  assert.equal(ventas.length, 2, 'se conservan las dos líneas antiguas');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 2, 'cada línea antigua permanece como un cliente/ticket');
  assert.notEqual(ventas[0].ticket_id, ventas[1].ticket_id);
  assert.equal(ventas[0].cantidad, 2);
  assert.equal(ventas[0].precio_unitario, null, 'las ventas antiguas siguen usando el precio actual del producto');
  assert.equal(ventas[0].costo_unitario, 10);
  const lotes = db.prepare('SELECT cantidad_actual, fecha_caducidad, origen FROM inventario_lotes WHERE producto_id = 1').all();
  assert.deepEqual(lotes, [{ cantidad_actual: 50, fecha_caducidad: null, origen: 'migracion' }],
    'el stock previo se conserva en un lote sin fecha hasta que se clasifique');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'ventas_antiguas'").get().n, 0);
});
