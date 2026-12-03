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
const lotes = require('../src/services/lotes');

const stock = (id) => db.prepare('SELECT stock_actual FROM productos WHERE id = ?').get(id).stock_actual;
const prod = (nombre) => db.prepare('SELECT * FROM productos WHERE nombre = ?').get(nombre);
const camposConError = (fn) => {
  try { fn(); } catch (e) { return Object.keys(e.errores || {}); }
  assert.fail('se esperaba un error de validación');
};
const fechaRelativa = (dias) => {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() + dias);
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
};
const crearProductoPrueba = (nombre, stock_actual = 0) => productos.crear({
  nombre, categoria: 'Pruebas', stock_actual, costo_unitario: 10, precio_venta: 12,
  costo_pedido: 20, porcentaje_mantener: 20, tiempo_entrega_dias: 2, demanda_anual: 100,
});

before(() => {
  crearTablas();
  sembrarDatos(db, { forzar: true });
});
after(() => {
  db.close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

describe('Datos de ejemplo', () => {
  test('el precio de venta de ejemplo no es menor al costo', () => {
    for (const p of PRODUCTOS) {
      assert.ok(p[4] >= p[3], `${p[0]}: precio menor al costo`);
    }
  });
  test('300 ventas (carritos), todas con al menos un producto', () => {
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, 300);
    const vacias = db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE id NOT IN (SELECT ticket_id FROM ventas)').get().n;
    assert.equal(vacias, 0);
  });
  test('hay carritos con varios productos', () => {
    const { n } = db.prepare('SELECT COUNT(*) AS n FROM (SELECT ticket_id FROM ventas GROUP BY ticket_id HAVING COUNT(*) > 1)').get();
    assert.ok(n > 50, `solo ${n} carritos con más de un producto`);
  });
  test('λ: cada carrito cuenta como 1 cliente (300 clientes en 30 días)', () => {
    const r = ventas.llegadasPorHora(30);
    assert.equal(r.total_clientes, 300);
    const items = db.prepare('SELECT COUNT(*) AS n FROM ventas').get().n;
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
    const antes = db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n;
    const r = ventas.registrar({ items: [{ producto_id: arroz.id, cantidad: 2 }, { producto_id: coca.id, cantidad: 1 }] });

    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, antes + 1);
    assert.equal(r.venta.items.length, 2);
    assert.equal(stock(arroz.id), arroz.stock_actual - 2);
    assert.equal(stock(coca.id), coca.stock_actual - 1);
    assert.equal(r.productos.find((p) => p.id === arroz.id).stock_vendible, stock(arroz.id));
    assert.equal(r.venta.total, 2 * arroz.precio_venta + coca.precio_venta);
    assert.equal(r.venta.ganancia, 2 * (arroz.precio_venta - arroz.costo_unitario) + (coca.precio_venta - coca.costo_unitario));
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
    const antes = db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n;
    assert.throws(() => ventas.registrar({ items: [{ producto_id: azucar.id, cantidad: 1 }, { producto_id: cafe.id, cantidad: 999 }] }),
      /Stock insuficiente para Café/);
    assert.equal(stock(azucar.id), azucar.stock_actual, 'el azúcar no se descontó');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, antes);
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
    assert.equal(c.total, 36);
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
    const vencimiento = fechaRelativa(90);
    const r = pedidos.recibir(o.id, { fecha_caducidad: vencimiento });
    assert.equal(r.estado, 'recibido');
    assert.ok(r.fecha_recibido);
    assert.equal(stock(leche.id), leche.stock_actual + 460);
    assert.equal(lotes.listar(leche.id).lotes.find((l) => l.fecha_caducidad === vencimiento).cantidad_actual, 460);
    assert.throws(() => pedidos.recibir(o.id), /ya estaba marcado como recibido/);
    assert.equal(stock(leche.id), leche.stock_actual + 460, 'no se suma dos veces');
  });
  test('no recibe un pedido si el lote llega vencido y conserva el pedido pendiente', () => {
    const harina = prod('Harina Famosa 1 kg');
    const o = pedidos.crear({ producto_id: harina.id, cantidad: 12 });
    assert.deepEqual(camposConError(() => pedidos.recibir(o.id, { fecha_caducidad: fechaRelativa(-1) })), ['fecha_caducidad']);
    assert.equal(pedidos.obtener(o.id).estado, 'pendiente');
    assert.equal(stock(harina.id), harina.stock_actual);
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

describe('Lotes y caducidad', () => {
  test('migra stock anterior como lote sin fecha y permite dividirlo sin duplicar unidades', () => {
    const p = crearProductoPrueba('Galletas loteable', 10);
    const creado = lotes.listar(p.id);
    assert.equal(creado.resumen.stock_sin_fecha, 10);
    lotes.registrar(p.id, { cantidad: 6, fecha_caducidad: fechaRelativa(45), modo: 'existente' });
    const actualizado = lotes.listar(p.id);
    assert.equal(stock(p.id), 10);
    assert.equal(actualizado.resumen.stock_sin_fecha, 4);
    assert.equal(actualizado.lotes.find((l) => l.fecha_caducidad === fechaRelativa(45)).cantidad_actual, 6);
  });

  test('al vender consume primero el lote con vencimiento más próximo y guarda la trazabilidad', () => {
    const p = crearProductoPrueba('Yogur FEFO');
    lotes.registrar(p.id, { cantidad: 3, fecha_caducidad: fechaRelativa(25) });
    lotes.registrar(p.id, { cantidad: 2, fecha_caducidad: fechaRelativa(10) });
    const antes = lotes.listar(p.id).lotes;
    const venceAntes = antes.find((l) => l.fecha_caducidad === fechaRelativa(10));
    const venceDespues = antes.find((l) => l.fecha_caducidad === fechaRelativa(25));

    const r = ventas.registrar({ items: [{ producto_id: p.id, cantidad: 3 }] });
    assert.equal(stock(p.id), 2);
    assert.deepEqual(
      db.prepare('SELECT lote_id, cantidad FROM venta_lotes WHERE venta_id = ? ORDER BY lote_id').all(r.ticket.lineas[0].id),
      [
        { lote_id: venceDespues.id, cantidad: 1 },
        { lote_id: venceAntes.id, cantidad: 2 },
      ].sort((a, b) => a.lote_id - b.lote_id),
    );
  });

  test('bloquea venta de unidades vencidas sin guardar el ticket y permite retirarlas como merma', () => {
    const p = crearProductoPrueba('Producto vencido', 4);
    const vencido = fechaRelativa(-1);
    lotes.registrar(p.id, { cantidad: 4, fecha_caducidad: vencido, modo: 'existente' });
    const antes = db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n;
    assert.throws(() => ventas.registrar({ items: [{ producto_id: p.id, cantidad: 1 }] }), /Stock insuficiente para Producto vencido/);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tickets').get().n, antes);
    assert.equal(stock(p.id), 4, 'el stock no se altera al intentar vender vencidos');

    const lote = lotes.listar(p.id).lotes.find((l) => l.fecha_caducidad === vencido);
    lotes.retirarMerma(p.id, lote.id, { cantidad: 4 });
    assert.equal(stock(p.id), 0);
    assert.equal(db.prepare('SELECT cantidad FROM mermas WHERE lote_id = ?').get(lote.id).cantidad, 4);
  });

  test('avisa dentro de 15 días y no acepta vencimiento pasado para lote nuevo', () => {
    const p = crearProductoPrueba('Leche próxima');
    lotes.registrar(p.id, { cantidad: 2, fecha_caducidad: fechaRelativa(10) });
    assert.equal(lotes.resumen(p.id).stock_por_vencer, 2);
    assert.deepEqual(camposConError(() => lotes.registrar(p.id, {
      cantidad: 1, fecha_caducidad: fechaRelativa(-1), modo: 'nuevo',
    })), ['fecha_caducidad']);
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
  test('el stock no puede modificarse desde edición de datos y se conserva la suma de lotes', () => {
    const p = productos.crear({ ...base, nombre: 'Stock por lote' });
    assert.deepEqual(camposConError(() => productos.actualizar(p.id, { ...base, nombre: 'Stock por lote', stock_actual: 12 })), ['stock_actual']);
    assert.equal(stock(p.id), base.stock_actual);
    assert.equal(lotes.listar(p.id).resumen.stock_sin_fecha, base.stock_actual);
  });
  test('al eliminar un producto se borran las ventas que quedan vacías', () => {
    const p = productos.crear({ ...base, nombre: 'Para borrar' });
    const otro = prod('Arroz Grano de Oro 1 kg');
    const sola = ventas.registrar({ items: [{ producto_id: p.id, cantidad: 1 }] }).venta.id;
    const mixta = ventas.registrar({ items: [{ producto_id: p.id, cantidad: 1 }, { producto_id: otro.id, cantidad: 1 }] }).venta.id;
    productos.eliminar(p.id);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tickets WHERE id = ?').get(sola).n, 0, 'el ticket solo con ese producto se elimina');
    assert.equal(ventas.obtener(mixta).items.length, 1, 'la venta mixta conserva el otro producto');
  });
});
