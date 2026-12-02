/**
 * Pruebas de Caja (ventas con carrito) y Pedidos, sobre una base SQLite temporal.
 * Ejecutar: npm test
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// La base temporal debe definirse ANTES de cargar los servicios
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'minimarket-test-'));
process.env.DB_PATH = path.join(DIR, 'prueba.db');

const { db, crearTablas } = require('../src/db/database');
const { sembrarDatos, PRODUCTOS } = require('../src/db/seed');
const ventas = require('../src/services/ventas');
const pedidos = require('../src/services/pedidos');
const productos = require('../src/services/productos');

const stock = (id) => db.prepare('SELECT stock_actual FROM productos WHERE id = ?').get(id).stock_actual;
const prod = (nombre) => db.prepare('SELECT * FROM productos WHERE nombre = ?').get(nombre);
const camposConError = (fn) => {
  try { fn(); } catch (e) { return Object.keys(e.errores || {}); }
  assert.fail('se esperaba un error de validación');
};

before(() => {
  crearTablas();
  sembrarDatos(db, { forzar: true });
});
after(() => {
  db.close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

describe('Datos de ejemplo', () => {
  test('precio de venta entre 20 % y 35 % sobre el costo', () => {
    for (const p of PRODUCTOS) {
      const margen = (p[8] - p[3]) / p[3];
      assert.ok(margen >= 0.2 && margen <= 0.35, `${p[0]}: margen ${(margen * 100).toFixed(1)} %`);
    }
  });
  test('300 ventas (carritos), todas con al menos un producto', () => {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ventas').get().n, 300);
    const vacias = db.prepare('SELECT COUNT(*) AS n FROM ventas WHERE id NOT IN (SELECT venta_id FROM venta_items)').get().n;
    assert.equal(vacias, 0);
  });
  test('hay carritos con varios productos', () => {
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM (SELECT venta_id FROM venta_items GROUP BY venta_id HAVING COUNT(*) > 1)').get();
    assert.ok(n > 50, `solo ${n} carritos con más de un producto`);
  });
  test('λ: cada carrito cuenta como 1 cliente (300 clientes en 30 días)', () => {
    const r = ventas.llegadasPorHora(30);
    assert.equal(r.total_clientes, 300);
    const items = db.prepare('SELECT COUNT(*) AS n FROM venta_items').get().n;
    assert.ok(items > 300, 'hay más líneas de producto que clientes');
  });
  test('la hora pico de los datos de ejemplo es 12:00–13:00 (la que usa el guion de la presentación)', () => {
    assert.equal(ventas.llegadasPorHora(30).pico.hora, 12);
  });
  test('pedidos de ejemplo: 1 pendiente (Café) y 3 recibidos', () => {
    const pend = pedidos.listar({ estado: 'pendiente' });
    assert.equal(pend.length, 1);
    assert.equal(pend[0].producto, 'Café Copacabana 250 g');
    assert.equal(pedidos.listar({ estado: 'recibido' }).length, 3);
  });
});

describe('Venta con carrito', () => {
  test('registra varios productos como una sola venta y descuenta el stock', () => {
    const arroz = prod('Arroz Grano de Oro 1 kg');
    const coca = prod('Coca-Cola 2 L');
    const antes = db.prepare('SELECT COUNT(*) AS n FROM ventas').get().n;
    const r = ventas.registrar({ items: [{ producto_id: arroz.id, cantidad: 2 }, { producto_id: coca.id, cantidad: 1 }] });

    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ventas').get().n, antes + 1);
    assert.equal(r.venta.items.length, 2);
    assert.equal(stock(arroz.id), arroz.stock_actual - 2);
    assert.equal(stock(coca.id), coca.stock_actual - 1);
    // Cobra a precio de venta: 2 × 12,00 + 1 × 14,00 = 38,00
    assert.equal(r.venta.total, 38);
    // Ganancia: 2 × (12 − 9,5) + 1 × (14 − 11) = 8,00
    assert.equal(r.venta.ganancia, 8);
  });
  test('el mismo producto repetido se suma en una sola línea', () => {
    const fideo = prod('Fideo Lazzaroni Tallarín 400 g');
    const r = ventas.registrar({ items: [{ producto_id: fideo.id, cantidad: 1 }, { producto_id: fideo.id, cantidad: 2 }] });
    assert.equal(r.venta.items.length, 1);
    assert.equal(r.venta.items[0].cantidad, 3);
  });
  test('sin stock suficiente no se registra nada (transacción completa)', () => {
    const azucar = prod('Azúcar Guabirá 1 kg');
    const cafe = prod('Café Copacabana 250 g');
    const antes = db.prepare('SELECT COUNT(*) AS n FROM ventas').get().n;
    assert.throws(() => ventas.registrar({ items: [{ producto_id: azucar.id, cantidad: 1 }, { producto_id: cafe.id, cantidad: 999 }] }),
      /No hay stock suficiente de Café/);
    assert.equal(stock(azucar.id), azucar.stock_actual, 'el azúcar no se descontó');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ventas').get().n, antes);
  });
  test('rechaza carrito vacío, cantidades negativas, cero, decimales o vacías', () => {
    const id = prod('Harina Famosa 1 kg').id;
    assert.deepEqual(camposConError(() => ventas.registrar({ items: [] })), ['items']);
    for (const cantidad of [-1, 0, 1.5, '', null]) {
      assert.deepEqual(camposConError(() => ventas.registrar({ items: [{ producto_id: id, cantidad }] })), ['items'], `cantidad ${cantidad}`);
    }
  });
  test('la venta de hoy aparece en el historial con su ganancia', () => {
    const hoy = ventas.ventasDeHoy();
    assert.ok(hoy.resumen.transacciones >= 2);
    assert.ok(hoy.resumen.ganancia > 0);
    assert.ok(hoy.ventas[0].detalle.includes('×'));
  });
  test('el comprobante se puede volver a consultar', () => {
    const r = ventas.registrar({ items: [{ producto_id: prod('Huevos (maple de 30)').id, cantidad: 1 }] });
    const c = ventas.obtener(r.venta.id);
    assert.equal(c.total, 38);
    assert.equal(c.items[0].producto, 'Huevos (maple de 30)');
  });
});

describe('Pedidos', () => {
  test('crea un pedido pendiente con fecha estimada = hoy + L', () => {
    const aceite = prod('Aceite Fino 900 ml'); // L = 4 días
    const o = pedidos.crear({ producto_id: aceite.id, cantidad: 359, proveedor: 'Industrias Fino' });
    assert.equal(o.estado, 'pendiente');
    assert.equal(o.fecha_estimada, pedidos.sumarDias(4));
    assert.equal(stock(aceite.id), aceite.stock_actual, 'crear el pedido no cambia el stock');
  });
  test('al recibirlo se suma la cantidad al stock, una sola vez', () => {
    const leche = prod('Leche PIL Entera 1 L');
    const o = pedidos.crear({ producto_id: leche.id, cantidad: 460 });
    const r = pedidos.recibir(o.id);
    assert.equal(r.estado, 'recibido');
    assert.ok(r.fecha_recibido);
    assert.equal(stock(leche.id), leche.stock_actual + 460);
    assert.throws(() => pedidos.recibir(o.id), /ya estaba marcado como recibido/);
    assert.equal(stock(leche.id), leche.stock_actual + 460, 'no se suma dos veces');
  });
  test('pendientes por producto', () => {
    const cafe = prod('Café Copacabana 250 g');
    assert.equal(pedidos.pendientesPorProducto()[cafe.id].cantidad, 120);
  });
  test('validaciones: producto, cantidad y fecha', () => {
    const id = prod('Azúcar Guabirá 1 kg').id;
    assert.deepEqual(camposConError(() => pedidos.crear({ cantidad: 5 })), ['producto_id']);
    for (const cantidad of [-5, 0, 2.5, '']) {
      assert.deepEqual(camposConError(() => pedidos.crear({ producto_id: id, cantidad })), ['cantidad'], `cantidad ${cantidad}`);
    }
    assert.deepEqual(camposConError(() => pedidos.crear({ producto_id: id, cantidad: 5, fecha_estimada: '2020-01-01' })), ['fecha_estimada']);
  });
  test('se puede eliminar un pendiente, pero no uno recibido', () => {
    const id = prod('Azúcar Guabirá 1 kg').id;
    const o = pedidos.crear({ producto_id: id, cantidad: 10 });
    pedidos.eliminar(o.id);
    assert.throws(() => pedidos.obtener(o.id), /no existe/);
    const recibido = pedidos.listar({ estado: 'recibido' })[0];
    assert.throws(() => pedidos.eliminar(recibido.id), /no se puede eliminar/);
  });
});

describe('Productos', () => {
  const base = {
    nombre: 'Producto de prueba', categoria: 'Pruebas', stock_actual: 10, costo_unitario: 10,
    costo_pedido: 20, porcentaje_mantener: 20, tiempo_entrega_dias: 2, demanda_anual: 100, precio_venta: 13,
  };
  test('guarda el precio de venta', () => {
    assert.equal(productos.crear(base).precio_venta, 13);
  });
  test('rechaza negativos, vacíos y precio menor al costo', () => {
    assert.deepEqual(camposConError(() => productos.crear({ ...base, nombre: 'X1', stock_actual: -1 })), ['stock_actual']);
    assert.deepEqual(camposConError(() => productos.crear({ ...base, nombre: 'X2', precio_venta: '' })), ['precio_venta']);
    assert.deepEqual(camposConError(() => productos.crear({ ...base, nombre: 'X3', precio_venta: 8 })), ['precio_venta']);
    assert.deepEqual(camposConError(() => productos.crear({ ...base, nombre: 'X4', costo_pedido: -3 })), ['costo_pedido']);
  });
  test('al eliminar un producto se borran las ventas que quedan vacías', () => {
    const p = productos.crear({ ...base, nombre: 'Para borrar' });
    const otro = prod('Arroz Grano de Oro 1 kg');
    const sola = ventas.registrar({ items: [{ producto_id: p.id, cantidad: 1 }] }).venta.id;
    const mixta = ventas.registrar({ items: [{ producto_id: p.id, cantidad: 1 }, { producto_id: otro.id, cantidad: 1 }] }).venta.id;
    productos.eliminar(p.id);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ventas WHERE id = ?').get(sola).n, 0, 'la venta solo con ese producto se elimina');
    assert.equal(ventas.obtener(mixta).items.length, 1, 'la venta mixta conserva el otro producto');
  });
});
