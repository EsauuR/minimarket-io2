/* ============================================================
   Pedidos a proveedores: Pendiente → Recibido
   Al marcar «Recibido» la cantidad se suma al stock del producto.
   ============================================================ */

const ped = { filtro: 'pendiente' };

const FILTROS_PEDIDOS = [
  ['pendiente', 'Pendientes', 'clock'],
  ['recibido', 'Recibidos', 'check-circle-2'],
  ['', 'Todos', 'list'],
];

vistas.pedidos = async function () {
  const [lista, productos] = await Promise.all([api(`/pedidos?estado=${ped.filtro}`), api('/inventarios')]);
  const todos = ped.filtro === '' ? lista : await api('/pedidos');
  const hoy = fechaMasDias(0);
  const pendientes = todos.filter((o) => o.estado === 'pendiente');
  const atrasados = pendientes.filter((o) => o.fecha_estimada < hoy).length;
  const llegaHoy = pendientes.filter((o) => o.fecha_estimada === hoy).length;
  const sinPedido = productos.filter((p) => p.pedir_ya && !p.pedido_pendiente);

  $contenido.innerHTML = `
    <div class="grid grid-kpi">
      <div class="card kpi" style="--color:var(--warning)">
        <span class="kpi-ico">${ico('truck')}</span><span class="kpi-label">Pedidos pendientes</span>
        <span class="kpi-valor">${pendientes.length}</span>
        <span class="kpi-pie">${pendientes.length ? `${fmtNum(pendientes.reduce((s, o) => s + o.cantidad, 0))} unidades en camino` : 'no esperas mercadería'}</span>
      </div>
      <div class="card kpi" style="--color:${atrasados ? COLOR.peligro : COLOR.primario}">
        <span class="kpi-ico">${ico('calendar-clock')}</span><span class="kpi-label">Llegan hoy</span>
        <span class="kpi-valor">${llegaHoy}</span>
        <span class="kpi-pie">${atrasados ? `<span class="texto-peligro">${atrasados} atrasado${atrasados > 1 ? 's' : ''}</span>` : 'ninguno atrasado'}</span>
      </div>
      <div class="card kpi" style="--color:${sinPedido.length ? COLOR.peligro : COLOR.acento}">
        <span class="kpi-ico">${ico('package-search')}</span><span class="kpi-label">Por agotarse sin pedido</span>
        <span class="kpi-valor">${sinPedido.length}</span>
        <span class="kpi-pie">${sinPedido.length ? esc(sinPedido.map((p) => p.nombre).join(', ')) : 'todo cubierto'}</span>
      </div>
    </div>

    ${sinPedido.length ? `
    <div class="aviso aviso-peligro">${ico('alert-triangle')}
      <div><strong>${sinPedido.length === 1 ? 'Hay 1 producto' : `Hay ${sinPedido.length} productos`} por agotarse sin pedido:</strong>
        ${botonesAlertaPedido(sinPedido)}</div>
    </div>` : ''}

    <div class="card">
      <div class="card-header">
        <div>
          <h2>Pedidos a proveedores</h2>
          <p class="sub">Cuando llegue la mercadería, márcala como recibida y se sumará al stock.</p>
        </div>
        <button class="btn btn-primario" id="btnNuevoPedido">${ico('plus')} Nuevo pedido</button>
      </div>
      <div class="segmentado segmentado-filtro" role="group" aria-label="Filtrar pedidos">
        ${FILTROS_PEDIDOS.map(([v, txt, icono]) => `<button type="button" data-filtro="${v}" aria-pressed="${ped.filtro === v}">${ico(icono)} ${txt}</button>`).join('')}
      </div>
      ${lista.length ? `<ul class="pedidos-lista">${lista.map((o) => filaPedido(o, hoy)).join('')}</ul>`
        : estadoVacio({
          icono: ped.filtro === 'pendiente' ? 'check-circle-2' : 'inbox', ok: ped.filtro === 'pendiente',
          titulo: ped.filtro === 'pendiente' ? 'No tienes pedidos pendientes' : 'No hay pedidos',
          texto: 'Registra un pedido desde la alerta «Pedir ya» o con el botón «Nuevo pedido».',
        })}
    </div>`;

  $contenido.querySelectorAll('[data-filtro]').forEach((b) => b.addEventListener('click', () => {
    ped.filtro = b.dataset.filtro;
    navegar();
  }));
  $contenido.querySelectorAll('[data-pedir]').forEach((b) => b.addEventListener('click', () =>
    registrarPedido(productos.find((p) => p.id === Number(b.dataset.pedir)), navegar)));
  $contenido.querySelectorAll('[data-recibir]').forEach((b) => b.addEventListener('click', () =>
    recibirPedido(lista.find((o) => o.id === Number(b.dataset.recibir)))));
  $contenido.querySelectorAll('[data-borrar]').forEach((b) => b.addEventListener('click', () =>
    eliminarPedido(lista.find((o) => o.id === Number(b.dataset.borrar)))));
  document.getElementById('btnNuevoPedido').addEventListener('click', () => nuevoPedido(productos));
};

function filaPedido(o, hoy) {
  const pendiente = o.estado === 'pendiente';
  let llegada;
  if (!pendiente) llegada = `Recibido el ${fmtFechaHora(o.fecha_recibido).slice(0, 10)}`;
  else if (o.fecha_estimada < hoy) llegada = `<span class="texto-peligro">Atrasado: debía llegar el ${fmtFechaCorta(o.fecha_estimada)}</span>`;
  else if (o.fecha_estimada === hoy) llegada = '<strong>Llega hoy</strong>';
  else llegada = `Llega el ${fmtFechaCorta(o.fecha_estimada)}`;

  return `
    <li class="pedido ${pendiente ? '' : 'pedido-recibido'}">
      <div class="pedido-info">
        <div class="pedido-titulo">
          <strong>${esc(o.producto)}</strong>
          <span class="badge ${pendiente ? 'badge-aviso' : 'badge-ok'}">${pendiente ? 'Pendiente' : 'Recibido'}</span>
        </div>
        <div class="pedido-datos">
          <span>${ico('package')} <strong>${fmtNum(o.cantidad)}</strong> unidades</span>
          <span>${ico('store')} ${o.proveedor ? esc(o.proveedor) : '<em>sin proveedor</em>'}</span>
          <span>${ico('calendar')} Pedido el ${fmtFechaHora(o.fecha_pedido).slice(0, 10)}</span>
          <span>${ico(pendiente ? 'truck' : 'check')} ${llegada}</span>
          <span>${ico('wallet')} ≈ ${fmtBs(o.costo_estimado)}</span>
        </div>
      </div>
      ${pendiente ? `
      <div class="pedido-acciones">
        <button class="btn btn-primario btn-chico" data-recibir="${o.id}">${ico('package-check')} Marcar recibido</button>
        <button class="btn-icono peligro" data-borrar="${o.id}" title="Eliminar pedido" aria-label="Eliminar el pedido de ${esc(o.producto)}">${ico('trash-2')}</button>
      </div>` : ''}
    </li>`;
}

async function recibirPedido(o) {
  const m = abrirModal(`
    <form id="formRecibirPedido" novalidate>
      <div class="modal-header"><h3>${ico('package-check')} Marcar pedido como recibido</h3>
        <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${ico('x')}</button></div>
      <div class="modal-body">
        <p>¿Llegaron las <strong>${fmtNum(o.cantidad)}</strong> unidades de <strong>${esc(o.producto)}</strong>?</p>
        <p>Se sumarán al stock: <strong>${fmtNum(o.stock_actual)}</strong> → <strong>${fmtNum(o.stock_actual + o.cantidad)}</strong> unidades.</p>
        <label class="campo">
          <span>Fecha de caducidad (opcional)</span>
          <input name="fecha_caducidad" type="date" min="${fechaMasDias(0)}" />
          <small class="error" data-error="fecha_caducidad"></small>
        </label>
        <p class="sub">Para productos que vencen, registra la fecha del lote recibido. Si no vence o no la conoces, déjala vacía.</p>
        <p class="error error-general"></p>
        <p class="sub">Si llegó una cantidad distinta, elimina este pedido y registra uno nuevo con la cantidad correcta.</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-cerrar>Cancelar</button>
        <button type="submit" class="btn btn-primario">Sí, recibido</button>
      </div>
    </form>`);
  m.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    form.querySelectorAll('.error').forEach((el) => { el.textContent = ''; });
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const r = await api(`/pedidos/${o.id}/recibir`, {
        method: 'POST',
        body: { fecha_caducidad: form.elements.fecha_caducidad.value || null },
      });
      cerrarModal();
      toast(`Recibido: ${r.producto} ahora tiene ${fmtNum(r.stock_actual)} unidades`);
      navegar();
    } catch (err) {
      btn.disabled = false;
      const errorFecha = form.querySelector('[data-error="fecha_caducidad"]');
      if (err.errores?.fecha_caducidad) errorFecha.textContent = err.errores.fecha_caducidad;
      form.querySelector('.error-general').textContent = err.message;
    }
  });
}

async function eliminarPedido(o) {
  const ok = await confirmar({
    titulo: 'Eliminar pedido',
    icono: 'trash-2',
    mensaje: `<p>¿Eliminar el pedido de <strong>${fmtNum(o.cantidad)} × ${esc(o.producto)}</strong>${o.proveedor ? ` a ${esc(o.proveedor)}` : ''}?</p>
      <p class="sub">Hazlo si cancelaste el pedido con el proveedor. El stock no cambia.</p>`,
    textoOk: 'Eliminar',
    peligro: true,
  });
  if (!ok) return;
  try {
    await api(`/pedidos/${o.id}`, { method: 'DELETE' });
    toast('Pedido eliminado');
  } catch (err) {
    toast(err.message, 'error');
  }
  navegar();
}

/** Elige el producto y abre el formulario de pedido con la cantidad sugerida. */
function nuevoPedido(productos) {
  if (!productos.length) return toast('Primero crea un producto en Inventario', 'error');
  const orden = [...productos].sort((a, b) => (b.pedir_ya - a.pedir_ya) || a.nombre.localeCompare(b.nombre));
  const m = abrirModal(`
    <form novalidate>
      <div class="modal-header"><h3>${ico('truck')} Nuevo pedido</h3>
        <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${ico('x')}</button></div>
      <div class="modal-body">
        <label class="campo">
          <span>¿Qué producto vas a pedir?</span>
          <select name="producto" class="select select-ancho" required>
            <option value="">Elige un producto…</option>
            ${orden.map((p) => `<option value="${p.id}">${esc(p.nombre)} — quedan ${fmtNum(p.stock_actual)}${p.pedir_ya ? ' · pedir ya' : ''}${p.pedido_pendiente ? ' · ya en camino' : ''}</option>`).join('')}
          </select>
          <small class="error" data-error="producto"></small>
        </label>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-cerrar>Cancelar</button>
        <button type="submit" class="btn btn-primario">Continuar ${ico('arrow-right')}</button>
      </div>
    </form>`);
  const form = m.querySelector('form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const p = productos.find((x) => x.id === Number(form.producto.value));
    if (!p) return mostrarErrorCampo(form, 'producto', 'Elige el producto que vas a pedir.');
    registrarPedido(p, navegar);
  });
}
