/* ============================================================
   Módulo de Inventarios (notación Hillier-Lieberman)
   ============================================================ */

const inv = {
  tab: 'productos',
  sel: null,            // id del producto seleccionado para el análisis
  productos: [],
  incluirCompra: false, // incluir d·c en la curva de costos
  calc: null,           // valores de la calculadora (se conservan al cambiar de pestaña)
};

vistas.inventarios = async function () {
  // Enlaces directos: #/inventarios/calculadora · #/inventarios/productos?id=5
  const [ruta, query] = location.hash.split('?');
  const sub = ruta.split('/')[2];
  if (sub === 'calculadora' || sub === 'productos') inv.tab = sub;
  if (esSimple()) inv.tab = 'productos'; // las calculadoras de modelos son del modo académico
  const idPedido = Number(new URLSearchParams(query || '').get('id'));
  let irADetalle = false;
  if (idPedido) {
    inv.tab = 'productos';
    inv.sel = idPedido;
    irADetalle = true;
    history.replaceState(null, '', '#/inventarios/productos');
  }

  $contenido.innerHTML = esSimple() ? '<div id="invPanel"></div>' : `
    <div class="tabs" role="tablist">
      <button class="tab" data-tab="productos" role="tab">${ico('package')} Productos y EOQ</button>
      <button class="tab" data-tab="calculadora" role="tab">${ico('calculator')} Calculadora de modelos</button>
    </div>
    <div id="invPanel"></div>`;
  $contenido.querySelectorAll('.tab').forEach((b) =>
    b.addEventListener('click', () => {
      inv.tab = b.dataset.tab;
      history.replaceState(null, '', `#/inventarios/${inv.tab}`); // sin disparar hashchange
      renderTabInv();
    }));
  await renderTabInv();
  if (irADetalle) {
    document.querySelector('tbody tr.seleccionada')?.scrollIntoView({ block: 'center' });
    document.getElementById('detalle')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

async function renderTabInv() {
  $contenido.querySelectorAll('.tab').forEach((b) => b.classList.toggle('activo', b.dataset.tab === inv.tab));
  limpiarGraficos();
  const panel = document.getElementById('invPanel');
  panel.innerHTML = '<div class="cargando">Cargando…</div>';
  try {
    if (inv.tab === 'productos') await tabProductos(panel);
    else await tabCalculadora(panel);
  } catch (err) {
    console.error(err);
    panel.innerHTML = `<div class="aviso aviso-peligro">${ico('alert-triangle')} <div>${esc(err.message)}</div></div>`;
  }
}

/* ============================================================
   Pestaña 1: Productos + EOQ básico
   ============================================================ */

async function tabProductos(panel) {
  inv.productos = await api('/inventarios');
  const alertas = inv.productos.filter((p) => p.pedir_ya);
  const alertasCaducidad = inv.productos.filter((p) => p.lotes_vencidos || p.lotes_por_vencer);
  if (!inv.productos.some((p) => p.id === inv.sel)) inv.sel = (alertas[0] || inv.productos[0])?.id ?? null;

  panel.innerHTML = `${alertasCaducidad.length ? `
    <div class="aviso ${alertasCaducidad.some((p) => p.lotes_vencidos) ? 'aviso-peligro' : 'aviso-info'}">
      ${ico(alertasCaducidad.some((p) => p.lotes_vencidos) ? 'alert-triangle' : 'calendar-clock')}
      <div><strong>Control de caducidad:</strong>
        ${alertasCaducidad.map((p) => `${esc(p.nombre)}: ${p.stock_vencido ? `<span class="texto-peligro">${fmtNum(p.stock_vencido)} vencidas</span>` : ''}
          ${p.stock_por_vencer ? `${p.stock_vencido ? ' · ' : ''}${fmtNum(p.stock_por_vencer)} por vencer en 15 días` : ''}`).join('; ')}.
        Abre «Lotes» en el producto para revisar o retirar unidades vencidas.</div>
    </div>` : ''}
  ${esSimple() ? productosSimpleHTML(alertas) : `
    ${alertas.length ? `
      <div class="aviso aviso-peligro">${ico('alert-triangle')}
        <div><strong>${alertas.length} producto${alertas.length > 1 ? 's' : ''} en punto de reorden:</strong>
          ${alertas.map((p) => esc(p.nombre)).join(', ')}.
          Su stock actual es menor o igual al punto de reorden R.
          ${botonesAlertaPedido(alertas)}</div>
      </div>` : ''}

    <div class="card">
      <div class="card-header">
        <div>
          <h2>Productos</h2>
          <p class="sub">Selecciona una fila: el análisis de abajo se actualizará para ese producto.</p>
        </div>
        <button class="btn btn-primario" id="btnNuevo">${ico('plus')} Nuevo producto</button>
      </div>
      ${inv.productos.length ? `
      <div class="tabla-wrap">
        <table class="tabla-click">
          <thead><tr>
            <th>Producto</th>
            <th class="num">Costo unitario</th>
            <th class="num">Stock</th>
            <th class="num">R</th>
            <th>Estado</th>
            <th class="num">Q*</th>
            <th class="num">N (pedidos/año)</th>
            <th class="num">T (días)</th>
            <th class="num">CT anual</th>
            <th class="acciones">Acciones</th>
          </tr></thead>
          <tbody>
            ${inv.productos.map((p) => `
              <tr data-id="${p.id}" class="${p.id === inv.sel ? 'seleccionada' : ''}">
                <td><div class="celda-producto">${esc(p.nombre)}<span>${esc(p.categoria)}</span></div></td>
                <td class="num">${fmtBs(p.costo_unitario)}</td>
                <td class="num">${fmtNum(p.stock_actual)}</td>
                <td class="num">${fmt(p.eoq.R, 1)}</td>
                <td>${badgeEstado(p)} ${badgePedido(p)}</td>
                <td class="num"><strong>${fmt(p.eoq.Q, 1)}</strong></td>
                <td class="num">${fmt(p.eoq.N, 2)}</td>
                <td class="num">${fmt(p.eoq.T, 1)}</td>
                <td class="num">${fmtBs(p.eoq.costos.total)}</td>
                <td class="acciones">
                  <button class="btn-icono" data-accion="editar" title="Editar" aria-label="Editar ${esc(p.nombre)}">
                    ${ico('pencil')}
                  </button>
                  <button class="btn-icono" data-accion="lotes" title="Lotes y caducidad" aria-label="Gestionar lotes de ${esc(p.nombre)}">
                    ${ico('calendar-clock')}
                  </button>
                  <button class="btn-icono peligro" data-accion="eliminar" title="Eliminar" aria-label="Eliminar ${esc(p.nombre)}">
                    ${ico('trash-2')}
                  </button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : estadoVacio({ icono: 'package-open', titulo: 'Aún no hay productos', texto: 'Crea el primero para calcular su lote económico y su punto de reorden.', accion: `<button class="btn btn-primario" id="btnNuevoVacio">${ico('plus')} Nuevo producto</button>` })}
    </div>

    <div id="detalle"></div>`}`;

  document.getElementById('btnNuevo').addEventListener('click', () => formularioProducto());
  panel.querySelectorAll('[data-pedir]').forEach((b) => b.addEventListener('click', () =>
    registrarPedido(inv.productos.find((p) => p.id === Number(b.dataset.pedir)), renderTabInv)));
  document.getElementById('btnNuevoVacio')?.addEventListener('click', () => formularioProducto());

  panel.querySelectorAll('tbody tr').forEach((tr) => {
    const id = Number(tr.dataset.id);
    tr.addEventListener('click', (e) => {
      const accion = e.target.closest('[data-accion]')?.dataset.accion;
      const prod = inv.productos.find((p) => p.id === id);
      if (accion === 'pedido') return registrarPedido(prod, renderTabInv);
      if (accion === 'lotes') return gestionarLotes(prod);
      if (accion === 'editar') return formularioProducto(prod);
      if (accion === 'eliminar') return eliminarProducto(prod);
      inv.sel = id;
      panel.querySelectorAll('tbody tr').forEach((f) => f.classList.toggle('seleccionada', f === tr));
      renderDetalle();
      document.getElementById('detalle').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  await renderDetalle();
}

function badgeEstado(p) {
  if (esSimple()) return badgeEstadoSimple(p);
  return p.pedir_ya
    ? '<span class="badge badge-peligro pulso">PEDIR YA</span>'
    : '<span class="badge badge-ok">OK</span>';
}

/* ---------- Modo simple: estado del stock, tabla y «Registrar pedido» ---------- */

/** Días que faltan para llegar al punto de reorden al ritmo de ventas actual. */
function diasHastaPedir(p) {
  const diaria = p.demanda_anual / 365;
  return diaria > 0 ? (p.stock_actual - p.eoq.R) / diaria : Infinity;
}

/** agotado · ya (stock ≤ R) · pronto (llega a R en 7 días o menos) · bien */
function estadoStock(p) {
  if (p.stock_actual <= 0) return 'agotado';
  if (p.pedir_ya) return 'ya';
  if (diasHastaPedir(p) <= 7) return 'pronto';
  return 'bien';
}

const ESTADOS_STOCK = {
  bien: ['Bien', 'badge-ok'],
  pronto: ['Pedir pronto', 'badge-aviso'],
  ya: ['Pedir ya', 'badge-peligro pulso'],
  agotado: ['Agotado', 'badge-agotado'],
};

function badgeEstadoSimple(p) {
  const [txt, clase] = ESTADOS_STOCK[estadoStock(p)];
  return `<span class="badge ${clase}">${txt}</span>`;
}

/** «Pedir cuando queden»: el mayor entero con stock ≤ R (misma regla que el estado «Pedir ya»). */
const pedirCuando = (p) => Math.max(0, Math.floor(p.eoq.R + 1e-9));

const diasTexto = (n) => { const d = Math.max(1, Math.round(n)); return `${d} día${d === 1 ? '' : 's'}`; };

function productosSimpleHTML(alertas) {
  const th = (txt, clave, num = true) => `<th class="${num ? 'num' : ''}"><span class="th-ayuda">${txt} ${ayuda(clave)}</span></th>`;
  return `
    ${alertas.length ? `
      <div class="aviso aviso-peligro">${ico('alert-triangle')}
        <div><strong>Tienes ${alertas.length} producto${alertas.length > 1 ? 's' : ''} por agotarse:</strong>
          ${alertas.map((p) => `${esc(p.nombre)} (pide ${fmtEntero(p.eoq.Q)} u)`).join(', ')}.
          ${botonesAlertaPedido(alertas)}</div>
      </div>` : ''}

    <div class="card">
      <div class="card-header">
        <div>
          <h2>Tus productos</h2>
          <p class="sub">Toca un producto para ver cuándo y cuánto pedir.</p>
        </div>
        <button class="btn btn-primario" id="btnNuevo">${ico('plus')} Nuevo producto</button>
      </div>
      ${inv.productos.length ? `
      <div class="tabla-wrap">
        <table class="tabla-click tabla-simple">
          <thead><tr>
            <th>Producto</th>
            ${th('Stock', 'stock')}
            ${th('Pedir cuando queden', 'reorden')}
            ${th('Cantidad ideal a pedir', 'cantidad')}
            ${th('Cada cuántos días pedir', 'frecuencia')}
            ${th('Gasto anual estimado', 'gasto')}
            ${th('Estado', 'estado', false)}
            <th class="acciones">Acciones</th>
          </tr></thead>
          <tbody>
            ${inv.productos.map((p) => `
              <tr data-id="${p.id}" class="${p.id === inv.sel ? 'seleccionada' : ''}">
                <td><div class="celda-producto">${esc(p.nombre)}<span>${esc(p.categoria)}</span></div></td>
                <td class="num"><strong>${fmtNum(p.stock_actual)}</strong></td>
                <td class="num">${fmtNum(pedirCuando(p))}</td>
                <td class="num">${fmtEntero(p.eoq.Q)} u</td>
                <td class="num">cada ${diasTexto(p.eoq.T)}</td>
                <td class="num">${fmtBsSimple(p.eoq.costos.total)}</td>
                <td><div class="celda-badges">${badgeEstadoSimple(p)} ${badgePedido(p)}</div></td>
                <td class="acciones">
                  <button class="btn-icono" data-accion="pedido" title="Registrar pedido recibido" aria-label="Registrar pedido de ${esc(p.nombre)}">
                    ${ico('truck')}
                  </button>
                  <button class="btn-icono" data-accion="lotes" title="Lotes y caducidad" aria-label="Gestionar lotes de ${esc(p.nombre)}">
                    ${ico('calendar-clock')}
                  </button>
                  <button class="btn-icono" data-accion="editar" title="Editar" aria-label="Editar ${esc(p.nombre)}">
                    ${ico('pencil')}
                  </button>
                  <button class="btn-icono peligro" data-accion="eliminar" title="Eliminar" aria-label="Eliminar ${esc(p.nombre)}">
                    ${ico('trash-2')}
                  </button>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>` : estadoVacio({ icono: 'package-open', titulo: 'Aún no hay productos', texto: 'Agrega el primero y el sistema te dirá cuándo y cuánto pedir.', accion: `<button class="btn btn-primario" id="btnNuevoVacio">${ico('plus')} Nuevo producto</button>` })}
    </div>

    <div id="detalle"></div>

    <p class="formula-nota nota-modo">${ico('graduation-cap')} Las calculadoras avanzadas (faltantes planeados, producción gradual y descuentos por cantidad) están en el <button type="button" class="enlace" data-modo-set="academico">modo académico</button>.</p>`;
}

/** Botones «Registrar pedido» dentro de la alerta (o «En camino» si ya hay un pedido pendiente). */
function botonesAlertaPedido(alertas) {
  return `<div class="acciones-fila sin-margen alerta-acciones">
    ${alertas.map((p) => p.pedido_pendiente
      ? badgePedido(p).replace('En camino', `${esc(p.nombre)}: en camino`)
      : `<button type="button" class="btn btn-chico btn-primario" data-pedir="${p.id}">${ico('truck')} Registrar pedido · ${esc(p.nombre)}</button>`).join('')}
  </div>`;
}

/** 'YYYY-MM-DD' de hoy + n días (n se redondea hacia arriba: L = 0,5 → mañana). */
function fechaMasDias(n) {
  const f = new Date();
  f.setDate(f.getDate() + Math.ceil(Number(n) || 0));
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}
const fmtFechaCorta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Etiqueta «En camino · llega dd/mm» para productos con un pedido pendiente. */
function badgePedido(p) {
  const pp = p.pedido_pendiente;
  if (!pp) return '';
  return `<a class="badge badge-camino" href="#/pedidos" title="${fmtNum(pp.cantidad)} unidades pedidas">${ico('truck')} En camino · llega ${fmtFechaCorta(pp.fecha_estimada)}</a>`;
}

/**
 * «Registrar pedido»: crea un pedido PENDIENTE con la cantidad sugerida (Q* redondeado, editable),
 * proveedor opcional y fecha estimada de llegada = hoy + tiempo de entrega L.
 * Acepta un producto completo o el resumen del dashboard ({ id, nombre, stock, Q, L }).
 * alTerminar se llama después de guardar (para refrescar la vista).
 */
async function registrarPedido(p, alTerminar) {
  const Q = p.Q ?? p.eoq?.Q;
  const L = p.L ?? p.tiempo_entrega_dias ?? 0;
  const stock = p.stock ?? p.stock_actual;
  const sugerida = Math.max(1, Math.round(Q || 1));
  const hoy = fechaMasDias(0);
  let proveedores = [];
  try { proveedores = [...new Set((await api('/pedidos')).map((o) => o.proveedor).filter(Boolean))].sort(); } catch { /* opcional */ }

  const m = abrirModal(`
    <form novalidate>
      <div class="modal-header"><h3>${ico('truck')} Registrar pedido</h3>
        <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${ico('x')}</button></div>
      <div class="modal-body">
        <p><strong>${esc(p.nombre)}</strong>: hoy quedan <strong>${fmtNum(stock)}</strong> unidades.</p>
        <p class="sub">El pedido queda <strong>pendiente</strong>. Cuando llegue la mercadería, márcalo como «Recibido» en Pedidos y se sumará al stock.</p>
        <div class="form-grid" style="grid-template-columns:minmax(0,1fr);margin-top:12px">
          <label class="campo">
            <span>${S('Cantidad a pedir', 'Cantidad a pedir (Q*)')}</span>
            <div class="input-unidad"><input name="cantidad" type="number" min="1" step="1" value="${sugerida}" inputmode="numeric" required /><em>u</em></div>
            <small class="ayuda">${S('Lo recomendado', 'Sugerido: Q* redondeado')} = ${fmtNum(sugerida)} unidades. Puedes cambiarlo.</small>
            <small class="error" data-error="cantidad"></small>
          </label>
          <label class="campo">
            <span>Proveedor <em class="opcional">(opcional)</em></span>
            <input name="proveedor" maxlength="100" list="listaProveedores" placeholder="Ej.: Distribuidora El Sol" autocomplete="off" />
            <datalist id="listaProveedores">${proveedores.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
            <small class="error" data-error="proveedor"></small>
          </label>
          <label class="campo">
            <span>Llegada estimada</span>
            <input name="fecha_estimada" type="date" min="${hoy}" value="${fechaMasDias(L)}" required />
            <small class="ayuda">${S('Hoy + días de entrega del proveedor', 'Hoy + tiempo de entrega L')} (${fmt(L, L % 1 ? 1 : 0)} día${Number(L) === 1 ? '' : 's'}).</small>
            <small class="error" data-error="fecha_estimada"></small>
          </label>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-cerrar>Cancelar</button>
        <button type="submit" class="btn btn-primario">${ico('check')} Registrar pedido</button>
      </div>
    </form>`);
  const form = m.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    limpiarErroresForm(form);
    const d = Object.fromEntries(new FormData(form));
    const cantidad = d.cantidad === '' ? NaN : Number(d.cantidad);
    let ok = true;
    if (Number.isNaN(cantidad)) { mostrarErrorCampo(form, 'cantidad', 'Escribe cuántas unidades vas a pedir.'); ok = false; }
    else if (!Number.isInteger(cantidad) || cantidad < 1) { mostrarErrorCampo(form, 'cantidad', 'Debe ser un número entero de 1 o más (sin negativos ni decimales).'); ok = false; }
    if (!d.fecha_estimada) { mostrarErrorCampo(form, 'fecha_estimada', 'Elige la fecha en que esperas recibir el pedido.'); ok = false; }
    else if (d.fecha_estimada < hoy) { mostrarErrorCampo(form, 'fecha_estimada', 'La fecha de llegada no puede ser anterior a hoy.'); ok = false; }
    if (!ok) return;

    if (modoPractica.activo) {
      modoPractica.eventos.add('pedido');
      cerrarModal();
      toast(`Práctica: el pedido de ${fmtNum(cantidad)} × ${p.nombre} no se guardó`, 'info');
      return;
    }
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const o = await api('/pedidos', { method: 'POST', body: { producto_id: p.id, cantidad, proveedor: d.proveedor, fecha_estimada: d.fecha_estimada } });
      cerrarModal();
      toast(`Pedido registrado: ${fmtNum(o.cantidad)} × ${o.producto}, llega el ${fmtFechaCorta(o.fecha_estimada)}`);
      await alTerminar?.();
    } catch (err) {
      btn.disabled = false;
      Object.entries(err.errores || {}).forEach(([k, msg]) => mostrarErrorCampo(form, k, msg));
      if (!Object.keys(err.errores || {}).length) toast(err.message, 'error');
    }
  });
}

/* ---------- Detalle de un producto ---------- */

async function renderDetalle() {
  limpiarGraficos();
  const cont = document.getElementById('detalle');
  const p = inv.productos.find((x) => x.id === inv.sel);
  if (!p) { cont.innerHTML = ''; return; }

  if (esSimple()) return renderDetalleSimple(cont, p);

  const d = p.demanda_anual, K = p.costo_pedido, c = p.costo_unitario;
  const i = p.porcentaje_mantener, Lt = p.tiempo_entrega_dias;
  const { h, Q, N, T, R, costos } = p.eoq;

  cont.innerHTML = `
    <div class="card seccion">
      <div class="card-header">
        <div>
          <h2>Análisis de inventario: ${esc(p.nombre)}</h2>
          <p class="sub">Detalle de la fila seleccionada. Cambia al elegir otro producto · año de 365 días.</p>
        </div>
        <div class="acciones-fila sin-margen">
          ${badgeEstado(p)} ${badgePedido(p)}
          ${p.pedir_ya && !p.pedido_pendiente ? `<button class="btn btn-chico btn-primario" id="btnPedidoAcad">${ico('truck')} Registrar pedido</button>` : ''}
        </div>
      </div>
      <div class="params">
        ${param('d', 'Demanda anual', `${fmtNum(d)} u/año`)}
        ${param('K', 'Costo por pedido', fmtBs(K))}
        ${param('c', 'Costo unitario', fmtBs(c))}
        ${param('i', 'Porcentaje de mantener', `${fmt(i, 1)} %`)}
        ${param('L', 'Tiempo de entrega', `${fmt(Lt, 1)} días`)}
        ${param('', 'Stock actual', `${fmtNum(p.stock_actual)} u`)}
        ${param('', 'Precio de venta', `${fmtBs(p.precio_venta)} <small>(+${fmt(((p.precio_venta - c) / c) * 100, 1)} % sobre c)</small>`)}
      </div>
    </div>

    <section class="card tarjeta-conclusion ${p.pedir_ya ? 'urgente' : ''}">
      ${ico(p.pedir_ya ? 'alert-triangle' : 'lightbulb')}
      <div>
        <h3>Conclusión</h3>
        <p>Para ${esc(p.nombre)}, pide aproximadamente <strong>${fmtNum(Math.round(Q))} unidades</strong> por pedido
          (Q* = ${fmt(Q, 1)}). Haz el próximo pedido cuando el stock llegue al punto de reorden
          <strong>R = ${fmt(R, 1)} unidades</strong>. El stock actual es ${fmtNum(p.stock_actual)}:
          <strong>${p.pedir_ya ? 'hay que pedir ahora' : 'todavía puedes esperar'}</strong>.</p>
      </div>
    </section>

    <div class="grid grid-resultados">
      ${resultado('Costo de mantener anual', 'h', `${fmtBs(h)} /u·año`,
        formula(L`h = i \cdot c`, L`h = ${tex(i / 100)} \times ${tex(c)} = ${texH(h)}`,
          'Es lo que cuesta mantener guardada una unidad durante un año.'))}
      ${resultado('Cantidad económica de pedido', 'Q^*', `${fmt(Q, 2)} u`,
        formula(L`Q^* = \sqrt{\dfrac{2dK}{h}}`,
          L`Q^* = \sqrt{\dfrac{2(${tex(d, 0)})(${tex(K)})}{${texH(h)}}} = ${tex(Q)}`,
          `Es la cantidad sugerida por pedido para equilibrar los costos de pedir y guardar stock. En la práctica: ≈ <strong>${fmtNum(Math.round(Q))}</strong> unidades.`), true)}
      ${resultado('Número de pedidos al año', 'N', `${fmt(N, 2)} pedidos`,
        formula(L`N = \dfrac{d}{Q^*}`, L`N = \dfrac{${tex(d, 0)}}{${tex(Q)}} = ${tex(N)}`,
          'Estima cuántas veces habría que hacer un pedido durante el año.'))}
      ${resultado('Tiempo entre pedidos', 'T', `${fmt(T, 1)} días`,
        formula(L`T = \dfrac{Q^*}{d} \cdot 365`,
          L`T = \dfrac{${tex(Q)}}{${tex(d, 0)}} \times 365 = ${tex(T, 1)}\ \text{días}`,
          'Es el intervalo aproximado entre un pedido y el siguiente.'))}
      ${resultado('Punto de reorden', 'R', `${fmt(R, 2)} u`,
        formula(L`R = \dfrac{d}{365} \cdot L`,
          L`R = \dfrac{${tex(d, 0)}}{365} \times ${tex(Lt, 1)} = ${tex(R)}`,
          `${p.pedir_ya
            ? `<span class="texto-peligro">Stock actual (${fmtNum(p.stock_actual)}) ≤ R → <strong>hay que hacer un pedido ahora</strong>.</span>`
            : `Stock actual (${fmtNum(p.stock_actual)}) &gt; R → todavía no es necesario pedir.`} R es el nivel de stock en que conviene volver a pedir, considerando el tiempo de entrega.`))}
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h2>Costo total anual</h2>
        <p class="sub">Desglose con Q = Q* = ${fmt(Q, 2)} u</p>
        <div class="tabla-wrap">
          <table class="tabla-costos">
            <tbody>
              <tr><td>Costo de compra</td><td class="tex-celda" data-tex="${esc(L`d \cdot c`)}"></td><td class="num">${fmtBs(costos.compra)}</td></tr>
              <tr><td>Costo de pedir</td><td class="tex-celda" data-tex="${esc(L`\tfrac{d}{Q}\,K`)}"></td><td class="num">${fmtBs(costos.pedir)}</td></tr>
              <tr><td>Costo de mantener</td><td class="tex-celda" data-tex="${esc(L`\tfrac{hQ}{2}`)}"></td><td class="num">${fmtBs(costos.mantener)}</td></tr>
              <tr class="fila-total"><td>Costo total CT</td><td></td><td class="num">${fmtBs(costos.total)}</td></tr>
            </tbody>
          </table>
        </div>
        <p class="formula-nota">El total anual suma lo que se paga por comprar productos, tramitar pedidos y mantener unidades guardadas.</p>
        ${formula(L`CT = d\,c + \dfrac{d}{Q}K + \dfrac{hQ}{2}`,
          L`CT = ${tex(d, 0)}(${tex(c)}) + \dfrac{${tex(d, 0)}}{${tex(Q)}}(${tex(K)}) + \dfrac{${texH(h)}(${tex(Q)})}{2} = ${tex(costos.total)}`,
          'En Q* el costo de pedir es igual al costo de mantener; el costo de compra d·c no depende de Q.')}
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2>Curva de costos en función de Q</h2>
            <p class="sub">El mínimo del costo total se alcanza en Q*</p>
          </div>
          <label class="check"><input type="checkbox" id="chkCompra" ${inv.incluirCompra ? 'checked' : ''}/> Incluir d·c</label>
        </div>
        <div class="chart-box chart-alto"><canvas id="gCurva"></canvas></div>
        <p class="formula-nota">El eje horizontal muestra cuántas unidades se piden (Q) y el vertical el costo anual en Bs. El punto más bajo indica la cantidad de pedido más económica.
          ${inv.incluirCompra
            ? 'El costo total del eje derecho también incluye la compra de productos; esa parte es constante y desplaza la curva hacia arriba.'
            : 'Se muestran los costos de pedir y mantener; la compra se omite porque no cambia al variar Q.'}</p>
      </div>
    </div>`;

  renderTex(cont);
  document.getElementById('btnPedidoAcad')?.addEventListener('click', () => registrarPedido(p, renderTabInv));

  document.getElementById('chkCompra').addEventListener('change', (e) => {
    inv.incluirCompra = e.target.checked;
    renderDetalle();
  });

  const { serie, optimo } = await api(`/inventarios/${p.id}/curva`);
  if (inv.sel !== p.id) return; // el usuario cambió de producto mientras cargaba
  dibujarCurva(serie, optimo);
}

/** Detalle en modo simple: frase de acción + 4 tarjetas con «Ver cálculo» (mismas fórmulas del modo académico). */
function renderDetalleSimple(cont, p) {
  const d = p.demanda_anual, K = p.costo_pedido, c = p.costo_unitario;
  const i = p.porcentaje_mantener, Lt = p.tiempo_entrega_dias;
  const { h, Q, N, T, R, costos } = p.eoq;
  const est = estadoStock(p);
  const q = fmtEntero(Q);
  const cuando = fmtNum(pedirCuando(p));
  const quedan = `Quedan <strong>${fmtNum(p.stock_actual)}</strong> unidades`;
  const entrega = Lt > 0 ? ` El proveedor tarda unos ${diasTexto(Lt)} en entregar.` : '';
  const frase = {
    agotado: `No queda ninguna unidad. Pide <strong>${q} unidades</strong> lo antes posible.${entrega}`,
    ya: `${quedan} y ya llegaste al punto de pedido. Pide <strong>${q} unidades</strong> ahora para no quedarte sin producto.${entrega}`,
    pronto: `${quedan}. En unos <strong>${diasTexto(diasHastaPedir(p))}</strong> bajarás a ${cuando}: ese día pide <strong>${q} unidades</strong>.`,
    bien: `${quedan}. Cuando queden <strong>${cuando}</strong> (en unos ${diasTexto(diasHastaPedir(p))}), pide <strong>${q} unidades</strong>.`,
  }[est];
  const pp = p.pedido_pendiente;
  const enCamino = pp ? ` <span class="texto-camino">${ico('truck')} Ya tienes ${pp.pedidos > 1 ? `${pp.pedidos} pedidos` : 'un pedido'} de ${fmtNum(pp.cantidad)} unidades en camino (llega el ${fmtFechaCorta(pp.fecha_estimada)}).</span>` : '';

  const tablaGasto = `
    <div class="tabla-wrap">
      <table class="tabla-costos">
        <tbody>
          <tr><td>Comprar la mercadería</td><td class="num">${fmtBs(costos.compra)}</td></tr>
          <tr><td>Hacer los pedidos</td><td class="num">${fmtBs(costos.pedir)}</td></tr>
          <tr><td>Guardar el producto</td><td class="num">${fmtBs(costos.mantener)}</td></tr>
          <tr class="fila-total"><td>Gasto anual</td><td class="num">${fmtBs(costos.total)}</td></tr>
        </tbody>
      </table>
    </div>`;

  cont.innerHTML = `
    <div class="card seccion">
      <div class="card-header">
        <div>
          <h2>${esc(p.nombre)} ${badgeEstadoSimple(p)}</h2>
          <p class="frase-accion">${frase}${enCamino}</p>
        </div>
        ${pp ? `<a class="btn" href="#/pedidos">${ico('truck')} Ver pedidos</a>`
          : `<button class="btn ${est === 'bien' ? '' : 'btn-primario'}" id="btnPedidoDetalle">${ico('truck')} Registrar pedido</button>`}
      </div>
    </div>

    <div class="grid grid-grandes seccion">
      ${tarjetaSimple('Pedir cuando queden', 'reorden', `${cuando} u`,
        Lt > 0 ? `Es lo que vendes mientras esperas al proveedor (${diasTexto(Lt)}).` : 'El proveedor entrega el mismo día.',
        formulaVisible(L`R = \dfrac{d}{365} \cdot L`, L`R = \dfrac{${tex(d, 0)}}{365} \times ${tex(Lt, 1)} = ${tex(R)}`,
          'R = punto de reorden, d = ventas al año, L = días de entrega.'))}
      ${tarjetaSimple('Cantidad ideal a pedir', 'cantidad', `${q} u`,
        'Pedir esta cantidad cada vez te da el menor gasto entre hacer pedidos y guardar mercadería.',
        formulaVisible(L`h = i \cdot c`, L`h = ${tex(i / 100)} \times ${tex(c)} = ${texH(h)}`, 'h = costo de guardar una unidad durante un año.')
        + formulaVisible(L`Q^* = \sqrt{\dfrac{2dK}{h}}`, L`Q^* = \sqrt{\dfrac{2(${tex(d, 0)})(${tex(K)})}{${texH(h)}}} = ${tex(Q)}`,
          'Q* = lote económico (EOQ), K = costo de hacer un pedido.'), true)}
      ${tarjetaSimple('Cada cuántos días pedir', 'frecuencia', `cada ${diasTexto(T)}`,
        N < 1 ? 'Menos de 1 pedido al año.' : `Unos ${fmtEntero(N)} pedidos al año.`,
        formulaVisible(L`N = \dfrac{d}{Q^*}`, L`N = \dfrac{${tex(d, 0)}}{${tex(Q)}} = ${tex(N)}`)
        + formulaVisible(L`T = \dfrac{Q^*}{d} \cdot 365`, L`T = \dfrac{${tex(Q)}}{${tex(d, 0)}} \times 365 = ${tex(T, 1)}\ \text{días}`))}
      ${tarjetaSimple('Gasto anual estimado', 'gasto', fmtBsSimple(costos.total),
        `Comprar ${fmtBsSimple(costos.compra)} + pedidos ${fmtBsSimple(costos.pedir)} + guardar ${fmtBsSimple(costos.mantener)}.`,
        tablaGasto + formulaVisible(L`CT = d\,c + \dfrac{d}{Q}K + \dfrac{hQ}{2}`,
          L`CT = ${tex(d, 0)}(${tex(c)}) + \dfrac{${tex(d, 0)}}{${tex(Q)}}(${tex(K)}) + \dfrac{${texH(h)}(${tex(Q)})}{2} = ${tex(costos.total)}`,
          'Con la cantidad ideal, lo que gastas en pedidos es igual a lo que gastas en guardar.'))}
    </div>

    <div class="card">
      <div class="card-header">
        <div><h2>Datos del producto</h2><p class="sub">Con estos datos se calculan las recomendaciones. Si cambian, edítalos.</p></div>
        <button class="btn btn-chico" id="btnEditarDetalle">${ico('pencil')} Editar datos</button>
      </div>
      <div class="params">
        ${paramSimple('Ventas al año', 'demanda', `${fmtNum(d)} u`)}
        ${paramSimple('Costo de hacer un pedido', 'costoPedido', fmtBs(K))}
        ${paramSimple('Precio de compra', 'precio', fmtBs(c))}
        ${paramSimple('Precio de venta', 'precioVenta', `${fmtBs(p.precio_venta)} <small>(ganas ${fmtBs(p.precio_venta - c)} c/u)</small>`)}
        ${paramSimple('Costo de guardar', 'costoGuardar', `${fmt(i, i % 1 ? 1 : 0)} % al año`)}
        ${paramSimple('Días de entrega', 'entrega', diasTexto(Lt))}
        ${paramSimple('Stock', 'stock', `${fmtNum(p.stock_actual)} u`)}
      </div>
    </div>`;

  renderTex(cont);
  document.getElementById('btnPedidoDetalle')?.addEventListener('click', () => registrarPedido(p, renderTabInv));
  document.getElementById('btnEditarDetalle').addEventListener('click', () => formularioProducto(p));
}

function paramSimple(desc, clave, valor) {
  return `<div class="param"><span class="desc">${desc}</span> ${ayuda(clave)}<div class="valor">${valor}</div></div>`;
}

function param(simbolo, desc, valor) {
  return `<div class="param">${simbolo ? `<span class="simbolo">${simbolo}</span> ` : ''}<span class="desc">${desc}</span><div class="valor">${valor}</div></div>`;
}

function resultado(titulo, simbolo, valor, formulaHtml, destacado = false) {
  return `
    <div class="card resultado ${destacado ? 'destacado' : ''}">
      <div class="resultado-titulo"><span class="tex-inline" data-tex="${esc(simbolo)}"></span> ${titulo}</div>
      <div class="resultado-valor">${valor}</div>
      ${formulaHtml}
    </div>`;
}

/** Plugin: línea vertical punteada en Q* con etiqueta. */
const pluginLineaQ = {
  id: 'lineaQ',
  afterDatasetsDraw(chart, args, opts) {
    if (opts.valor == null) return;
    const { ctx, chartArea, scales } = chart;
    const x = scales.x.getPixelForValue(opts.valor);
    ctx.save();
    ctx.strokeStyle = COLOR.peligro;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = COLOR.peligro;
    ctx.font = "600 12px 'Inter', sans-serif";
    ctx.textAlign = x > chartArea.right - 90 ? 'right' : 'left';
    ctx.fillText(opts.etiqueta, x + (ctx.textAlign === 'left' ? 6 : -6), chartArea.top + 14);
    ctx.restore();
  },
};

function dibujarCurva(serie, opt) {
  const conCompra = inv.incluirCompra;
  const ctOpt = conCompra ? opt.costos.total : opt.costos.pedir + opt.costos.mantener;
  const linea = (label, color, campo, extra = {}) => ({
    label, borderColor: color, backgroundColor: color, pointRadius: 0, borderWidth: 2, tension: .2,
    data: serie.map((s) => ({ x: s.Q, y: s[campo] })), ...extra,
  });

  nuevoGrafico('gCurva', {
    type: 'line',
    data: {
      datasets: [
        linea('Costo de pedir (d/Q)·K', COLOR.naranja, 'pedir'),
        linea('Costo de mantener h·Q/2', COLOR.acento, 'mantener'),
        linea(conCompra ? 'Costo total CT' : 'Costo total relevante', COLOR.primario,
          conCompra ? 'total' : 'relevante', { borderWidth: 3, yAxisID: conCompra ? 'y2' : 'y' }),
        {
          type: 'scatter', label: 'Óptimo Q*', data: [{ x: opt.Q, y: ctOpt }],
          backgroundColor: COLOR.peligro, borderColor: cssVar('--surface'), borderWidth: 2, pointRadius: 7,
          yAxisID: conCompra ? 'y2' : 'y',
        },
      ],
    },
    options: {
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      plugins: {
        legend: { display: true, position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } },
        tooltip: {
          callbacks: {
            title: (items) => `Q = ${fmt(items[0].parsed.x, 1)} u`,
            label: (it) => `${it.dataset.label}: ${fmtBs(it.parsed.y)}`,
          },
        },
        lineaQ: { valor: opt.Q, etiqueta: `Q* = ${fmt(opt.Q, 1)}` },
      },
      scales: {
        x: { type: 'linear', title: { display: true, text: 'Cantidad a pedir Q (unidades)' }, grid: { color: COLOR.grid } },
        y: { beginAtZero: true, title: { display: true, text: 'Costo anual (Bs)' }, grid: { color: COLOR.grid } },
        ...(conCompra ? {
          y2: { position: 'right', title: { display: true, text: 'CT con compra (Bs)' }, grid: { display: false } },
        } : {}),
      },
    },
    plugins: [pluginLineaQ],
  });
}

const fmtFechaCaducidad = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

async function gestionarLotes(producto) {
  try {
    const datos = await api(`/productos/${producto.id}/lotes`);
    const disponiblesSinFecha = datos.resumen.stock_sin_fecha;
    const modal = abrirModal(`
      <div class="modal-header">
        <h3>${ico('calendar-clock')} Lotes y caducidad · ${esc(producto.nombre)}</h3>
        <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${ico('x')}</button>
      </div>
      <div class="modal-body">
        <p class="sub">El stock total es ${fmtNum(datos.producto.stock_actual)} u. Se venden primero los lotes que vencen antes (FEFO); los vencidos no se pueden vender.</p>
        ${disponiblesSinFecha ? `<div class="aviso aviso-info">${ico('info')} <div>Hay ${fmtNum(disponiblesSinFecha)} u sin fecha. Puedes asignarles una fecha en vez de sumarlas otra vez al stock.</div></div>` : ''}
        <div class="tabla-wrap">
          <table class="tabla">
            <thead><tr><th>Lote</th><th>Vence</th><th class="num">Disponible</th><th>Estado</th><th class="acciones">Acción</th></tr></thead>
            <tbody>${datos.lotes.map((lote) => `
              <tr>
                <td>#${lote.id}</td>
                <td>${lote.fecha_caducidad ? fmtFechaCaducidad(lote.fecha_caducidad) : 'Sin fecha'}</td>
                <td class="num">${fmtNum(lote.cantidad_actual)} u</td>
                <td><span class="badge ${lote.estado === 'vencido' ? 'badge-peligro' : lote.estado === 'por_vencer' || lote.estado === 'sin_fecha' ? 'badge-aviso' : 'badge-ok'}">
                  ${lote.estado === 'por_vencer' ? 'Vence pronto' : lote.estado === 'sin_fecha' ? 'Sin fecha' : lote.estado === 'vencido' ? 'Vencido' : 'Vigente'}
                </span></td>
                <td class="acciones">${lote.estado === 'vencido' && lote.cantidad_actual > 0
                  ? `<button type="button" class="btn btn-chico btn-peligro" data-merma="${lote.id}">Retirar ${fmtNum(lote.cantidad_actual)} u</button>`
                  : '—'}</td>
              </tr>`).join('') || '<tr><td colspan="5">No hay lotes registrados.</td></tr>'}</tbody>
          </table>
        </div>
        <form id="formLote" class="form-grid">
          <label class="campo campo-ancho">
            <span>¿Qué stock vas a registrar?</span>
            <select name="modo" class="select select-ancho">
              <option value="nuevo">Agregar unidades nuevas al stock</option>
              ${disponiblesSinFecha ? '<option value="existente">Asignar fecha a unidades actuales sin fecha (no suma stock)</option>' : ''}
            </select>
          </label>
          <label class="campo">
            <span>Cantidad</span>
            <input name="cantidad" type="number" min="1" max="1000000" step="1" required />
            <small class="error" data-error="cantidad"></small>
          </label>
          <label class="campo">
            <span>Fecha de caducidad</span>
            <input name="fecha_caducidad" type="date" />
            <small class="error" data-error="fecha_caducidad"></small>
          </label>
          <p class="formula-nota campo-ancho">Deja la fecha vacía si el producto no vence o aún no la conoces. Los lotes sin fecha se venderán después de los lotes con fecha.</p>
          <p class="error error-general campo-ancho"></p>
          <div class="modal-footer campo-ancho">
            <button type="button" class="btn" data-cerrar>Cerrar</button>
            <button type="submit" class="btn btn-primario">Guardar lote</button>
          </div>
        </form>
        ${datos.mermas.length ? `
          <h4>Retiros por vencimiento</h4>
          <ul class="lista-simple">${datos.mermas.map((m) =>
            `<li>${fmtNum(m.cantidad)} u · lote #${m.lote_id} · ${fmtFechaHora(m.fecha_hora)}</li>`).join('')}</ul>` : ''}
      </div>`);

    modal.querySelector('#formLote').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      form.querySelectorAll('.error').forEach((el) => { el.textContent = ''; });
      form.querySelectorAll('.invalido').forEach((el) => el.classList.remove('invalido'));
      const cantidad = form.elements.cantidad.value;
      if (!form.elements.cantidad.checkValidity()) {
        form.elements.cantidad.classList.add('invalido');
        form.querySelector('[data-error="cantidad"]').textContent = 'Escribe una cantidad entera mayor que cero.';
        return;
      }
      if (form.elements.modo.value === 'existente' && !form.elements.fecha_caducidad.value) {
        form.elements.fecha_caducidad.classList.add('invalido');
        form.querySelector('[data-error="fecha_caducidad"]').textContent = 'Indica la fecha del lote que estás identificando.';
        return;
      }
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        await api(`/productos/${producto.id}/lotes`, {
          method: 'POST',
          body: {
            cantidad: Number(cantidad),
            fecha_caducidad: form.elements.fecha_caducidad.value || null,
            modo: form.elements.modo.value,
          },
        });
        toast(form.elements.modo.value === 'existente' ? 'Fecha asignada al stock existente' : 'Lote agregado al stock');
        cerrarModal();
        await renderTabInv();
        await gestionarLotes(producto);
      } catch (err) {
        btn.disabled = false;
        for (const [campo, mensaje] of Object.entries(err.errores || {})) {
          const error = form.querySelector(`[data-error="${campo}"]`);
          if (error) error.textContent = mensaje;
        }
        form.querySelector('.error-general').textContent = err.message;
      }
    });

    modal.querySelectorAll('[data-merma]').forEach((boton) => boton.addEventListener('click', async () => {
      const lote = datos.lotes.find((item) => item.id === Number(boton.dataset.merma));
      const ok = await confirmar({
        titulo: 'Retirar lote vencido',
        icono: 'trash-2',
        mensaje: `<p>¿Confirmas que retiraste como merma las <strong>${fmtNum(lote.cantidad_actual)} unidades</strong> del lote vencido de <strong>${esc(producto.nombre)}</strong>?</p>
          <p>La cantidad se descontará del stock y quedará registrada en el historial de mermas.</p>`,
        textoOk: 'Confirmar retiro',
        peligro: true,
      });
      if (!ok) {
        cerrarModal();
        await gestionarLotes(producto);
        return;
      }
      try {
        await api(`/productos/${producto.id}/lotes/${lote.id}/merma`, {
          method: 'POST', body: { cantidad: lote.cantidad_actual },
        });
        toast('Lote retirado del stock como merma');
        cerrarModal();
        await renderTabInv();
        await gestionarLotes(producto);
      } catch (err) {
        toast(err.message, 'error');
      }
    }));
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ---------- CRUD: formulario, eliminar ---------- */

const CAMPOS_PRODUCTO = [
  { id: 'nombre', etiqueta: 'Nombre', tipo: 'text', ancho: 2, attrs: 'maxlength="100" required' },
  { id: 'categoria', etiqueta: 'Categoría', tipo: 'text', attrs: 'maxlength="50" required list="listaCategorias"' },
  { id: 'stock_actual', etiqueta: 'Stock actual', tip: 'stock', unidad: 'u', attrs: 'min="0" step="1" required' },
  { id: 'costo_unitario', etiqueta: 'Costo unitario (c)', simple: 'Precio de compra por unidad', tip: 'precio', unidad: 'Bs', attrs: 'min="0.01" step="0.01" required' },
  { id: 'precio_venta', etiqueta: 'Precio de venta', simple: 'Precio de venta al público', tip: 'precioVenta', unidad: 'Bs', attrs: 'min="0.01" step="0.01" required' },
  { id: 'costo_pedido', etiqueta: 'Costo fijo por pedido (K)', simple: 'Costo de hacer un pedido', tip: 'costoPedido', unidad: 'Bs', attrs: 'min="0.01" step="0.01" required' },
  { id: 'porcentaje_mantener', etiqueta: 'Porcentaje de mantener (i)', simple: 'Costo de guardar (% al año)', tip: 'costoGuardar', unidad: '%', attrs: 'min="0.01" max="100" step="0.01" required' },
  { id: 'tiempo_entrega_dias', etiqueta: 'Tiempo de entrega (L)', simple: 'Días de entrega del proveedor', tip: 'entrega', unidad: 'días', attrs: 'min="0" max="365" step="0.5" required' },
  { id: 'demanda_anual', etiqueta: 'Demanda anual (d)', simple: 'Ventas al año', tip: 'demanda', unidad: 'u/año', attrs: 'min="1" step="1" required' },
];

function formularioProducto(prod = null) {
  const editar = !!prod;
  const categorias = [...new Set(inv.productos.map((p) => p.categoria))].sort();

  const m = abrirModal(`
    <form id="formProducto" novalidate>
      <div class="modal-header">
        <h3>${editar ? 'Editar producto' : 'Nuevo producto'}</h3>
        <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${ico('x')}</button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          ${CAMPOS_PRODUCTO.map((f) => `
            <label class="campo ${f.ancho === 2 ? 'campo-ancho' : ''}">
              <span>${S(f.simple || f.etiqueta, f.etiqueta)}${esSimple() && f.tip ? ` ${ayuda(f.tip)}` : ''}</span>
              <div class="input-unidad">
                <input name="${f.id}" type="${f.tipo || 'number'}" ${f.attrs}
                       ${editar && f.id === 'stock_actual' ? 'readonly aria-readonly="true"' : ''}
                       value="${prod ? esc(prod[f.id]) : ''}" />
                ${f.unidad ? `<em>${f.unidad}</em>` : ''}
              </div>
              <small class="error" data-error="${f.id}"></small>
              ${editar && f.id === 'stock_actual' ? '<small class="ayuda">El stock se modifica desde «Lotes y caducidad» para conservar el detalle de cada lote.</small>' : ''}
              ${f.id === 'costo_pedido' ? '<small class="ayuda">Costo de tramitar cada pedido al proveedor; no es un precio por unidad.</small>' : ''}
              ${f.id === 'precio_venta' ? '<small class="texto-peligro" data-aviso-precio hidden>El precio de venta es menor al costo unitario.</small>' : ''}
            </label>`).join('')}
        </div>
        <datalist id="listaCategorias">${categorias.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
        <p class="error error-general"></p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-cerrar>Cancelar</button>
        <button type="submit" class="btn btn-primario">${editar ? 'Guardar cambios' : 'Crear producto'}</button>
      </div>
    </form>`);

  const form = m.querySelector('form');
  const precioInput = form.elements.precio_venta;
  const costoInput = form.elements.costo_unitario;
  const avisoPrecio = form.querySelector('[data-aviso-precio]');
  const actualizarAvisoPrecio = () => {
    const precio = Number(precioInput.value);
    const costo = Number(costoInput.value);
    avisoPrecio.hidden = !precioInput.value || !costoInput.value || !Number.isFinite(precio) ||
      !Number.isFinite(costo) || precio >= costo;
  };
  precioInput.addEventListener('input', actualizarAvisoPrecio);
  costoInput.addEventListener('input', actualizarAvisoPrecio);
  actualizarAvisoPrecio();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    form.querySelectorAll('.error').forEach((el) => (el.textContent = ''));
    form.querySelectorAll('.invalido').forEach((el) => el.classList.remove('invalido'));

    // Validación del navegador (mensajes en español propios)
    let valido = true;
    for (const input of form.querySelectorAll('input')) {
      if (!input.checkValidity()) {
        valido = false;
        input.classList.add('invalido');
        form.querySelector(`[data-error="${input.name}"]`).textContent = mensajeValidez(input);
      }
    }
    // El precio de venta no debe quedar por debajo del costo
    const costo = Number(form.costo_unitario.value);
    const precio = Number(form.precio_venta.value);
    if (valido && precio < costo) {
      valido = false;
      form.precio_venta.classList.add('invalido');
      form.querySelector('[data-error="precio_venta"]').textContent =
        `No puede ser menor que el precio de compra (${fmtBs(costo)}): perderías dinero en cada venta.`;
    }
    if (!valido) {
      form.querySelector('.invalido')?.focus();
      return;
    }

    const datos = Object.fromEntries(new FormData(form));
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const guardado = await api(editar ? `/productos/${prod.id}` : '/productos', {
        method: editar ? 'PUT' : 'POST', body: datos,
      });
      cerrarModal();
      toast(editar ? 'Producto actualizado' : 'Producto creado');
      inv.sel = guardado.id;
      await renderTabInv();
    } catch (err) {
      btn.disabled = false;
      for (const [campo, msg] of Object.entries(err.errores || {})) {
        form.querySelector(`[name="${campo}"]`)?.classList.add('invalido');
        const el = form.querySelector(`[data-error="${campo}"]`);
        if (el) el.textContent = msg;
      }
      form.querySelector('.error-general').textContent = err.message;
    }
  });
}

function mensajeValidez(input) {
  const v = input.validity;
  if (v.valueMissing || (input.type === 'number' && input.value === '' && !v.badInput)) return 'Este dato es obligatorio.';
  if (v.badInput) return 'Escribe solo números (usa punto o coma para los decimales).';
  if (v.rangeUnderflow) {
    if (Number(input.min) === 0) return 'No puede ser negativo.';
    if (Number(input.min) < 1) return 'Debe ser mayor a 0.';
    return `Debe ser ${input.min} o más.`;
  }
  if (v.rangeOverflow) return `Debe ser ${input.max} o menos.`;
  if (v.stepMismatch) return input.step === '1' ? 'Debe ser un número entero (sin decimales).' : 'Usa como máximo dos decimales.';
  if (v.tooLong) return `Máximo ${input.maxLength} caracteres.`;
  return 'Revisa este dato.';
}

async function eliminarProducto(prod) {
  const { total_ventas, total_pedidos } = await api(`/productos/${prod.id}`);
  const ok = await confirmar({
    titulo: 'Eliminar producto',
    mensaje: `<p>¿Seguro que deseas eliminar <strong>${esc(prod.nombre)}</strong>?</p>
      ${total_ventas || total_pedidos ? `<p class="texto-peligro">También se eliminarán
        ${total_ventas ? `sus registros en <strong>${fmtNum(total_ventas)}</strong> venta(s)` : ''}${total_ventas && total_pedidos ? ' y ' : ''}${total_pedidos ? `<strong>${fmtNum(total_pedidos)}</strong> pedido(s)` : ''}.
        Esto cambia el historial y el cálculo de clientes por hora.</p>` : ''}
      <p class="sub">Esta acción no se puede deshacer.</p>`,
    textoOk: 'Eliminar',
    peligro: true,
  });
  if (!ok) return;
  try {
    await api(`/productos/${prod.id}`, { method: 'DELETE' });
    toast('Producto eliminado');
    if (inv.sel === prod.id) inv.sel = null;
    await renderTabInv();
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ============================================================
   Pestaña 2: Calculadora de modelos
   ============================================================ */

function rangosEjemplo(c) {
  const r = (x) => Math.round(x * 100) / 100;
  return [
    { min: 1, max: 199, c: r(c) },
    { min: 200, max: 499, c: r(c * 0.97) },
    { min: 500, max: '', c: r(c * 0.94) },
  ];
}

function calcDesdeProducto(p) {
  return {
    d: p.demanda_anual, K: p.costo_pedido, c: p.costo_unitario, i: p.porcentaje_mantener,
    p: Math.round(p.costo_unitario * 0.5 * 100) / 100, // costo de faltante sugerido
    r: p.demanda_anual * 3,                            // tasa de producción sugerida
    rangos: rangosEjemplo(p.costo_unitario),
    productoId: p.id,
  };
}

async function tabCalculadora(panel) {
  if (!inv.productos.length) inv.productos = await api('/inventarios');
  if (!inv.calc) {
    const base = inv.productos.find((p) => p.id === inv.sel) || inv.productos[0];
    inv.calc = base ? calcDesdeProducto(base)
      : { d: 1000, K: 50, c: 10, i: 20, p: 5, r: 3000, rangos: rangosEjemplo(10), productoId: null };
  }
  const v = inv.calc;
  const campo = (id, etq, unidad, val, attrs = 'min="0" step="any"') => `
    <label class="campo">
      <span>${etq}</span>
      <div class="input-unidad"><input id="c_${id}" type="number" ${attrs} value="${esc(val)}" />${unidad ? `<em>${unidad}</em>` : ''}</div>
      <small class="error" data-error="${id}"></small>
      <small class="ayuda">${{
        d: 'Unidades que se espera vender en un año.',
        K: 'Gasto fijo cada vez que se tramita un pedido al proveedor.',
        c: 'Costo de compra de una unidad; no es el precio de venta.',
        i: 'Porcentaje anual del costo unitario que cuesta guardar stock.',
        p: 'Costo estimado por unidad faltante durante un año.',
        r: 'Unidades que se reponen o producen en un año; debe superar la demanda.',
      }[id]}</small>
    </label>`;

  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Datos base</h2>
          <p class="sub">Comunes a los tres modelos. Puedes cargarlos desde un producto o escribirlos a mano.</p>
        </div>
        <select id="calcProducto" class="select">
          <option value="">— Cargar desde producto —</option>
          ${inv.productos.map((p) => `<option value="${p.id}" ${p.id === v.productoId ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}
        </select>
      </div>
      <div class="form-grid form-grid-4" id="calcBase">
        ${campo('d', 'Demanda anual (d)', 'u/año', v.d)}
        ${campo('K', 'Costo por pedido (K)', 'Bs', v.K)}
        ${campo('c', 'Costo unitario (c)', 'Bs', v.c)}
        ${campo('i', 'Porcentaje de mantener (i)', '%', v.i, 'min="0" max="100" step="any"')}
      </div>
      <p class="formula-nota" id="notaH"></p>
    </div>

    <div class="card seccion">
      <div class="card-header">
        <div>
          <h2>1. EOQ con faltantes planeados</h2>
          <p class="sub">Se permite que el inventario llegue a negativo; los faltantes se surten al llegar el pedido.</p>
        </div>
      </div>
      <div class="form-grid form-grid-4">
        ${campo('p', 'Costo de faltante (p)', 'Bs/u·año', v.p)}
      </div>
      <div id="resFaltantes" class="res-calc"></div>
    </div>

    <div class="card seccion">
      <div class="card-header">
        <div>
          <h2>2. EOQ con producción gradual</h2>
          <p class="sub">El lote llega (o se produce) a una tasa r mientras se sigue consumiendo a la tasa d.</p>
        </div>
      </div>
      <div class="form-grid form-grid-4">
        ${campo('r', 'Tasa de producción (r)', 'u/año', v.r)}
      </div>
      <div id="resProduccion" class="res-calc"></div>
    </div>

    <div class="card seccion">
      <div class="card-header">
        <div>
          <h2>3. Descuentos por cantidad</h2>
          <p class="sub">Ingresa los rangos de cantidad y su precio unitario. Deja vacío el máximo del último rango (sin límite).</p>
        </div>
      </div>
      <div class="tabla-wrap">
        <table class="tabla-rangos">
          <thead><tr><th>Rango</th><th>Desde (u)</th><th>Hasta (u)</th><th>Precio c<sub>j</sub> (Bs)</th><th></th></tr></thead>
          <tbody id="filasRangos"></tbody>
        </table>
      </div>
      <div class="acciones-fila">
        <button class="btn" id="btnAgregarRango">${ico('plus')} Agregar rango</button>
        <button class="btn btn-primario" id="btnCalcDesc">Calcular</button>
      </div>
      <small class="error" data-error="rangos"></small>
      <div id="resDescuentos" class="res-calc"></div>
    </div>`;

  renderRangos();

  document.getElementById('calcProducto').addEventListener('change', (e) => {
    const p = inv.productos.find((x) => x.id === Number(e.target.value));
    if (!p) return;
    inv.calc = calcDesdeProducto(p);
    tabCalculadora(panel);
  });

  ['d', 'K', 'c', 'i'].forEach((k) => document.getElementById(`c_${k}`).addEventListener('change', () => {
    leerCalc();
    calcularTodo();
  }));
  document.getElementById('c_p').addEventListener('change', () => { leerCalc(); calcFaltantes(); });
  document.getElementById('c_r').addEventListener('change', () => { leerCalc(); calcProduccion(); });
  document.getElementById('btnAgregarRango').addEventListener('click', () => {
    leerCalc();
    const ult = inv.calc.rangos.at(-1);
    const desde = ult ? (Number(ult.max) || Number(ult.min) + 100) + 1 : 1;
    if (ult && ult.max === '') ult.max = desde - 1;
    inv.calc.rangos.push({ min: desde, max: '', c: ult ? Math.round(ult.c * 0.97 * 100) / 100 : inv.calc.c });
    renderRangos();
  });
  document.getElementById('btnCalcDesc').addEventListener('click', () => { leerCalc(); calcDescuentos(); });

  calcularTodo();
}

function renderRangos() {
  const tbody = document.getElementById('filasRangos');
  tbody.innerHTML = inv.calc.rangos.map((r, k) => `
    <tr data-k="${k}">
      <td>${k + 1}</td>
      <td><input type="number" class="input-tabla" data-f="min" min="1" step="1" value="${esc(r.min)}" /></td>
      <td><input type="number" class="input-tabla" data-f="max" min="1" step="1" value="${esc(r.max)}" placeholder="∞" /></td>
      <td><input type="number" class="input-tabla" data-f="c" min="0" step="0.01" value="${esc(r.c)}" /></td>
      <td>${inv.calc.rangos.length > 1
        ? `<button class="btn-icono peligro" data-quitar="${k}" title="Quitar rango" aria-label="Quitar rango ${k + 1}">${ico('x')}</button>` : ''}</td>
    </tr>`).join('');
  tbody.querySelectorAll('[data-quitar]').forEach((b) => b.addEventListener('click', () => {
    leerCalc();
    inv.calc.rangos.splice(Number(b.dataset.quitar), 1);
    renderRangos();
    calcDescuentos();
  }));
}

function leerCalc() {
  const val = (id) => document.getElementById(`c_${id}`).value;
  Object.assign(inv.calc, { d: val('d'), K: val('K'), c: val('c'), i: val('i'), p: val('p'), r: val('r') });
  inv.calc.rangos = [...document.querySelectorAll('#filasRangos tr')].map((tr) => ({
    min: tr.querySelector('[data-f=min]').value,
    max: tr.querySelector('[data-f=max]').value,
    c: tr.querySelector('[data-f=c]').value,
  }));
}

function calcularTodo() {
  const { c, i } = inv.calc;
  const h = (Number(i) / 100) * Number(c);
  document.getElementById('notaH').innerHTML = Number.isFinite(h) && h > 0
    ? `Costo de mantener: h = i·c = ${fmt(Number(i) / 100)} × ${fmt(Number(c))} = <strong>${fmt(h, 4)} Bs/u·año</strong>`
    : '';
  calcFaltantes();
  calcProduccion();
  calcDescuentos();
}

function mostrarErrores(cont, err, campos) {
  campos.forEach((k) => {
    const el = document.querySelector(`[data-error="${k}"]`);
    if (el) el.textContent = err?.errores?.[k] || '';
    document.getElementById(`c_${k}`)?.classList.toggle('invalido', !!err?.errores?.[k]);
  });
  if (err) cont.innerHTML = `<div class="aviso aviso-peligro">${ico('alert-triangle')} <div>${esc(err.message)}</div></div>`;
}

/* ---------- 1. Faltantes planeados ---------- */
async function calcFaltantes() {
  const cont = document.getElementById('resFaltantes');
  const { d, K, c, i, p } = inv.calc;
  let r;
  try {
    r = await api('/inventarios/faltantes', { method: 'POST', body: { d, K, c, i, p } });
    mostrarErrores(cont, null, ['d', 'K', 'c', 'i', 'p']);
  } catch (err) { return mostrarErrores(cont, err, ['d', 'K', 'c', 'i', 'p']); }

  const e = r.entrada, h = r.h, cs = r.costos;
  const raiz = L`\sqrt{\dfrac{2(${tex(e.d, 0)})(${tex(e.K)})}{${texH(h)}}}`;
  cont.innerHTML = `
    <div class="grid grid-resultados">
      ${resultado('Cantidad óptima a pedir', 'Q^*', `${fmt(r.Q, 2)} u`,
        formula(L`Q^* = \sqrt{\dfrac{2dK}{h}}\sqrt{\dfrac{p+h}{p}}`,
          L`Q^* = ${raiz}\sqrt{\dfrac{${tex(e.p)}+${texH(h)}}{${tex(e.p)}}} = ${tex(r.Q)}`,
          'Tamaño sugerido del pedido cuando se aceptan faltantes temporales.'), true)}
      ${resultado('Inventario máximo', 'S^*', `${fmt(r.S, 2)} u`,
        formula(L`S^* = \sqrt{\dfrac{2dK}{h}}\sqrt{\dfrac{p}{p+h}}`,
          L`S^* = ${raiz}\sqrt{\dfrac{${tex(e.p)}}{${tex(e.p)}+${texH(h)}}} = ${tex(r.S)}`,
          'Mayor cantidad disponible justo después de reponer el pedido.'))}
      ${resultado('Faltante máximo', 'Q^* - S^*', `${fmt(r.faltante, 2)} u`,
        formula(L`\text{Faltante máx.} = Q^* - S^*`, L`= ${tex(r.Q)} - ${tex(r.S)} = ${tex(r.faltante)}`,
          'Unidades que podrían quedar pendientes mientras llega el siguiente pedido.'))}
      ${resultado('Pedidos y ciclo', 'N,\ T', `${fmt(r.N, 2)} pedidos · ${fmt(r.T, 1)} días`,
        formula(L`N = \dfrac{d}{Q^*},\quad T = \dfrac{Q^*}{d}\cdot 365`,
          L`N = ${tex(r.N)},\quad T = ${tex(r.T, 1)}\ \text{días}`,
          `Indica cuántos pedidos hacer al año y cada cuántos días. Con inventario: ${fmt(r.t_con_inventario, 1)} días; con faltante: ${fmt(r.t_con_faltante, 1)} días.`))}
    </div>
    ${tablaCostos([
      ['Costo de compra', L`d\,c`, cs.compra],
      ['Costo de pedir', L`\tfrac{dK}{Q}`, cs.pedir],
      ['Costo de mantener', L`\tfrac{hS^2}{2Q}`, cs.mantener],
      ['Costo de faltante', L`\tfrac{p(Q-S)^2}{2Q}`, cs.faltante],
    ], cs.total, L`CT = d\,c + \dfrac{dK}{Q} + \dfrac{hS^2}{2Q} + \dfrac{p\,(Q-S)^2}{2Q}`,
      `Comparado con el EOQ básico (CT = ${fmtBs(r.total_basico)}), permitir faltantes ahorra
       <strong>${fmtBs(r.total_basico - cs.total)}</strong> al año. Si p → ∞ el modelo vuelve al EOQ básico.`)}`;
  renderTex(cont);
}

/* ---------- 2. Producción gradual ---------- */
async function calcProduccion() {
  const cont = document.getElementById('resProduccion');
  const { d, K, c, i, r: tasa } = inv.calc;
  let r;
  try {
    r = await api('/inventarios/produccion', { method: 'POST', body: { d, K, c, i, r: tasa } });
    mostrarErrores(cont, null, ['d', 'K', 'c', 'i', 'r']);
  } catch (err) { return mostrarErrores(cont, err, ['d', 'K', 'c', 'i', 'r']); }

  const e = r.entrada, h = r.h, cs = r.costos;
  const fac = L`\left(1-\tfrac{${tex(e.d, 0)}}{${tex(e.r, 0)}}\right)`;
  cont.innerHTML = `
    <div class="grid grid-resultados">
      ${resultado('Tamaño óptimo del lote', 'Q^*', `${fmt(r.Q, 2)} u`,
        formula(L`Q^* = \sqrt{\dfrac{2dK}{h\left(1-\frac{d}{r}\right)}}`,
          L`Q^* = \sqrt{\dfrac{2(${tex(e.d, 0)})(${tex(e.K)})}{${texH(h)}${fac}}} = ${tex(r.Q)}`,
          'Cantidad a producir o reponer por ciclo cuando el stock llega gradualmente.'), true)}
      ${resultado('Inventario máximo', 'I_{max}', `${fmt(r.Imax, 2)} u`,
        formula(L`I_{max} = Q\left(1-\dfrac{d}{r}\right)`,
          L`I_{max} = ${tex(r.Q)}${fac} = ${tex(r.Imax)}`,
          'Máximo stock acumulado: parte del lote se consume mientras se produce o repone.'))}
      ${resultado('Pedidos y ciclo', 'N,\ T', `${fmt(r.N, 2)} lotes · ${fmt(r.T, 1)} días`,
        formula(L`N = \dfrac{d}{Q^*},\quad T = \dfrac{Q^*}{d}\cdot 365`,
          L`N = ${tex(r.N)},\quad T = ${tex(r.T, 1)}\ \text{días}`,
          'Resume cuántos lotes se necesitan al año y el intervalo entre ellos.'))}
      ${resultado('Tiempo de producción', 't_p', `${fmt(r.t_produccion, 1)} días`,
        formula(L`t_p = \dfrac{Q^*}{r}\cdot 365`,
          L`t_p = \dfrac{${tex(r.Q)}}{${tex(e.r, 0)}}\times 365 = ${tex(r.t_produccion, 1)}`,
          'Días necesarios para producir o reponer un lote completo.'))}
    </div>
    ${tablaCostos([
      ['Costo de compra', L`d\,c`, cs.compra],
      ['Costo de pedir / preparar', L`\tfrac{dK}{Q}`, cs.pedir],
      ['Costo de mantener', L`\tfrac{h\,I_{max}}{2}`, cs.mantener],
    ], cs.total, L`CT = d\,c + \dfrac{dK}{Q} + \dfrac{h\,Q\left(1-\frac{d}{r}\right)}{2}`,
      `Comparado con el EOQ básico (Q* = ${fmt(r.Q_basico, 2)}, CT = ${fmtBs(r.total_basico)}), el reabastecimiento
       gradual ahorra <strong>${fmtBs(r.total_basico - cs.total)}</strong> al año. Si r → ∞ el modelo vuelve al EOQ básico.`)}`;
  renderTex(cont);
}

/* ---------- 3. Descuentos por cantidad ---------- */
async function calcDescuentos() {
  const cont = document.getElementById('resDescuentos');
  const { d, K, i, rangos } = inv.calc;
  let r;
  try {
    r = await api('/inventarios/descuentos', { method: 'POST', body: { d, K, i, rangos } });
    mostrarErrores(cont, null, ['d', 'K', 'i', 'rangos']);
  } catch (err) { return mostrarErrores(cont, err, ['d', 'K', 'i', 'rangos']); }

  const e = r.entrada;
  const best = r.filas[r.mejor];
  const etiquetaRango = (f) => `${fmtNum(f.min)} – ${f.max === null ? '∞' : fmtNum(f.max)}`;

  cont.innerHTML = `
    <p class="sub">Cada fila representa un precio por volumen. El sistema compara el costo anual completo y marca con “Mínimo” la alternativa más económica.</p>
    <div class="tabla-wrap">
      <table class="tabla-descuentos">
        <thead><tr>
          <th>Rango (u)</th>
          <th class="num">c<sub>j</sub></th>
          <th class="num">h<sub>j</sub> = i·c<sub>j</sub></th>
          <th class="num">Q calculado</th>
          <th class="num">Q ajustado</th>
          <th class="num">Costo compra</th>
          <th class="num">Costo pedir</th>
          <th class="num">Costo mantener</th>
          <th class="num">CT</th>
        </tr></thead>
        <tbody>
          ${r.filas.map((f, k) => `
            <tr class="${k === r.mejor ? 'fila-optima' : ''}">
              <td>${etiquetaRango(f)} ${k === r.mejor ? '<span class="badge badge-ok">Mínimo</span>' : ''}</td>
              <td class="num">${fmtBs(f.c)}</td>
              <td class="num">${fmt(f.h, 4)}</td>
              <td class="num">${fmt(f.Q_calculado, 2)}</td>
              <td class="num"><strong>${fmt(f.Q_ajustado, 2)}</strong>
                ${f.ajuste !== 'factible' ? `<div class="ajuste">${f.ajuste}</div>` : ''}</td>
              <td class="num">${fmtBs(f.costos.compra)}</td>
              <td class="num">${fmtBs(f.costos.pedir)}</td>
              <td class="num">${fmtBs(f.costos.mantener)}</td>
              <td class="num"><strong>${fmtBs(f.costos.total)}</strong></td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>

    <div class="conclusion">
      ${ico('check-circle-2')} Conviene pedir <strong>${fmt(best.Q_ajustado, 2)} unidades</strong> por pedido al precio de
      <strong>${fmtBs(best.c)}</strong> (rango ${etiquetaRango(best)}), con un costo total anual de
      <strong>${fmtBs(best.costos.total)}</strong>.
    </div>

    <div class="grid grid-formulas">
      ${formula(L`Q_j = \sqrt{\dfrac{2dK}{i\,c_j}}`,
        L`Q_{${r.mejor + 1}} = \sqrt{\dfrac{2(${tex(e.d, 0)})(${tex(e.K)})}{${tex(e.i / 100)}(${tex(best.c)})}} = ${tex(best.Q_calculado)}`,
        'Paso 1: EOQ para cada precio c<sub>j</sub>, con h<sub>j</sub> = i·c<sub>j</sub>.')}
      ${formula(L`Q_j^{aj} = \begin{cases} \text{mín}_j & \text{si } Q_j < \text{mín}_j \\ \text{máx}_j & \text{si } Q_j > \text{máx}_j \\ Q_j & \text{en otro caso} \end{cases}`,
        null,
        'Paso 2: si Q<sub>j</sub> no cae en su rango se ajusta al extremo más cercano (por la convexidad de CT es el mejor punto factible del rango).')}
      ${formula(L`CT_j = d\,c_j + \dfrac{d}{Q_j}K + \dfrac{i\,c_j\,Q_j}{2}`,
        L`CT_{${r.mejor + 1}} = ${tex(e.d, 0)}(${tex(best.c)}) + \dfrac{${tex(e.d, 0)}}{${tex(best.Q_ajustado)}}(${tex(e.K)}) + \dfrac{${texH(best.h)}(${tex(best.Q_ajustado)})}{2} = ${tex(best.costos.total)}`,
        'Paso 3: se elige el rango con el menor CT (incluye el costo de compra, que cambia con el precio).')}
    </div>`;
  renderTex(cont);
}

function tablaCostos(filas, total, formulaGeneral, nota) {
  return `
    <div class="grid grid-2 grid-costos">
      <div class="tabla-wrap">
        <table class="tabla-costos">
          <tbody>
            ${filas.map(([n, f, v]) => `<tr><td>${n}</td><td class="tex-celda" data-tex="${esc(f)}"></td><td class="num">${fmtBs(v)}</td></tr>`).join('')}
            <tr class="fila-total"><td>Costo total CT</td><td></td><td class="num">${fmtBs(total)}</td></tr>
          </tbody>
        </table>
      </div>
      ${formula(formulaGeneral, null, nota)}
    </div>`;
}
