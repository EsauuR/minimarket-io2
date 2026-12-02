/* ============================================================
   Módulo Caja / Ventas — conecta Inventarios con Colas
   ============================================================ */

const caja = {
  tab: 'pos',
  productos: [],
  posProducto: null,                       // id seleccionado en el punto de venta
  filtros: { desde: '', hasta: '', producto_id: '' },
  dias: 30,                                // período de observación (demanda y λ)
  horaSel: null,                           // hora seleccionada en el gráfico de λ
};

// [id, texto en modo académico, ícono, texto en modo simple]
const TABS_CAJA = [
  ['pos', 'Punto de venta', 'scan-barcode'],
  ['historial', 'Historial', 'history'],
  ['demanda', 'Demanda real', 'trending-up', 'Ventas al año'],
  ['llegadas', 'Llegadas λ', 'clock', 'Clientes por hora'],
];

const franja = (h) => `${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00`;

vistas.caja = async function () {
  const sub = location.hash.split('/')[2];
  if (TABS_CAJA.some(([id]) => id === sub)) caja.tab = sub;

  $contenido.innerHTML = `
    <div class="tabs" role="tablist">
      ${TABS_CAJA.map(([id, txt, icono, simple]) => `<button class="tab" data-tab="${id}" role="tab">${ico(icono)} ${S(simple || txt, txt)}</button>`).join('')}
    </div>
    <div id="cajaPanel"></div>`;
  $contenido.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
    caja.tab = b.dataset.tab;
    history.replaceState(null, '', `#/caja/${caja.tab}`);
    renderTabCaja();
  }));
  await renderTabCaja();
};

async function renderTabCaja() {
  $contenido.querySelectorAll('.tab').forEach((b) => b.classList.toggle('activo', b.dataset.tab === caja.tab));
  limpiarGraficos();
  const panel = document.getElementById('cajaPanel');
  panel.innerHTML = '<div class="cargando">Cargando…</div>';
  try {
    await { pos: tabPos, historial: tabHistorial, demanda: tabDemanda, llegadas: tabLlegadas }[caja.tab](panel);
  } catch (err) {
    console.error(err);
    panel.innerHTML = `<div class="aviso aviso-peligro">${ico('alert-triangle')} <div>${esc(err.message)}</div></div>`;
  }
}

function selectorDias(id) {
  return `
    <label class="check">Período:
      <select id="${id}" class="select">
        ${[7, 14, 30, 60, 90].map((n) => `<option value="${n}" ${n === caja.dias ? 'selected' : ''}>últimos ${n} días</option>`).join('')}
      </select>
    </label>`;
}

const textoPeriodo = (r) =>
  `Del ${fmtFecha(r.desde)} al ${fmtFecha(r.hasta)} (${r.dias} días completos; se excluye hoy porque el día aún no termina).`;

function fmtFecha(iso) {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/* ============================================================
   1. Punto de venta
   ============================================================ */

async function tabPos(panel) {
  const [productos, hoy] = await Promise.all([api('/inventarios'), api('/ventas/hoy')]);
  caja.productos = productos;
  if (!productos.some((p) => p.id === caja.posProducto && p.stock_actual > 0)) {
    caja.posProducto = (productos.find((p) => p.stock_actual > 0) || productos[0])?.id ?? null;
  }

  panel.innerHTML = `
    <div class="grid grid-pos">
      <form class="card" id="formVenta" novalidate>
        <h2>Nueva venta</h2>
        <p class="sub">Cada venta registrada cuenta como un cliente atendido en caja.</p>

        <label class="campo">
          <span>Producto</span>
          <select name="producto_id" id="posProducto" class="select select-ancho">
            ${productos.map((p) => `<option value="${p.id}" ${p.id === caja.posProducto ? 'selected' : ''}
                ${p.stock_actual === 0 ? 'disabled' : ''}>${esc(p.nombre)} — stock ${fmtNum(p.stock_actual)}${p.stock_actual === 0 ? ' (agotado)' : ''}</option>`).join('')}
          </select>
          <small class="error" data-error="producto_id"></small>
        </label>

        <div id="posInfo"></div>

        <label class="campo">
          <span>Cantidad</span>
          <div class="stepper">
            <button type="button" class="btn" data-paso="-1" aria-label="Restar uno">−</button>
            <input name="cantidad" id="posCantidad" type="number" min="1" step="1" value="1" inputmode="numeric" />
            <button type="button" class="btn" data-paso="1" aria-label="Sumar uno">+</button>
          </div>
          <small class="error" data-error="cantidad"></small>
        </label>

        <div class="pos-total"><span>Importe (a costo)</span><strong id="posImporte">—</strong></div>
        <button type="submit" class="btn btn-primario btn-grande" id="btnVender">${ico('check')} Registrar venta</button>
        <div id="posAviso"></div>
      </form>

      <div class="card">
        <div class="card-header">
          <div><h2>Ventas de hoy</h2><p class="sub" id="hoyResumen"></p></div>
        </div>
        <div id="listaHoy"></div>
      </div>
    </div>`;

  const $sel = document.getElementById('posProducto');
  const $cant = document.getElementById('posCantidad');

  const actualizarInfo = () => {
    const p = caja.productos.find((x) => x.id === Number($sel.value));
    caja.posProducto = p?.id ?? null;
    document.getElementById('posInfo').innerHTML = p ? `
      <div class="pos-info">
        <div><span>Stock</span><strong>${fmtNum(p.stock_actual)} u</strong></div>
        ${esSimple()
          ? `<div><span>Pedir cuando queden ${ayuda('reorden')}</span><strong>${fmtNum(pedirCuando(p))} u</strong></div>`
          : `<div><span>Punto de reorden R</span><strong>${fmt(p.eoq.R, 1)} u</strong></div>`}
        <div><span>Costo unitario</span><strong>${fmtBs(p.costo_unitario)}</strong></div>
        <div><span>Estado</span>${badgeEstado(p)}</div>
      </div>` : '';
    $cant.max = p ? p.stock_actual : '';
    const n = Number($cant.value);
    document.getElementById('posImporte').textContent =
      p && Number.isInteger(n) && n > 0 ? fmtBs(n * p.costo_unitario) : '—';
  };

  $sel.addEventListener('change', () => { limpiarErroresForm(panel); actualizarInfo(); });
  $cant.addEventListener('input', () => { limpiarErroresForm(panel); actualizarInfo(); });
  panel.querySelectorAll('[data-paso]').forEach((b) => b.addEventListener('click', () => {
    $cant.value = Math.max(1, (parseInt($cant.value, 10) || 0) + Number(b.dataset.paso));
    actualizarInfo();
  }));

  document.getElementById('formVenta').addEventListener('submit', async (e) => {
    e.preventDefault();
    limpiarErroresForm(panel);
    const p = caja.productos.find((x) => x.id === Number($sel.value));
    const cantidad = Number($cant.value);

    // Validación en el navegador (el servidor vuelve a validar)
    if (!p) return mostrarErrorCampo(panel, 'producto_id', 'Selecciona un producto.');
    if (!Number.isInteger(cantidad) || cantidad < 1) return mostrarErrorCampo(panel, 'cantidad', 'La cantidad debe ser un entero mayor o igual a 1.');
    if (cantidad > p.stock_actual) {
      return mostrarErrorCampo(panel, 'cantidad', `Stock insuficiente: solo hay ${p.stock_actual} unidad(es) de ${p.nombre}.`);
    }

    const btn = document.getElementById('btnVender');
    btn.disabled = true;
    try {
      const r = await api('/ventas', { method: 'POST', body: { producto_id: p.id, cantidad } });
      toast(`Venta registrada: ${r.venta.cantidad} × ${r.venta.producto}`);
      Object.assign(p, r.producto);                              // stock, R y estado nuevos
      $sel.selectedOptions[0].textContent = `${p.nombre} — stock ${fmtNum(p.stock_actual)}${p.stock_actual === 0 ? ' (agotado)' : ''}`;
      if (p.stock_actual === 0) $sel.selectedOptions[0].disabled = true;
      $cant.value = 1;
      actualizarInfo();
      document.getElementById('posAviso').innerHTML = p.pedir_ya && esSimple() ? `
        <div class="aviso aviso-peligro aviso-compacto">${ico('alert-triangle')} <div><strong>Pedir ya:</strong> ${esc(p.nombre)}: quedan
          ${fmtNum(p.stock_actual)}, pide ${fmtEntero(p.eoq.Q)} unidades.
          <a href="#/inventarios">Ver inventario →</a></div></div>` : p.pedir_ya ? `
        <div class="aviso aviso-peligro aviso-compacto">${ico('alert-triangle')} <div><strong>PEDIR YA:</strong> ${esc(p.nombre)} quedó con
          ${fmtNum(p.stock_actual)} u, que es ≤ R = ${fmt(p.eoq.R, 1)} u. Conviene pedir Q* ≈ ${fmtNum(Math.round(p.eoq.Q))} u.
          <a href="#/inventarios">Ver inventarios →</a></div></div>` : '';
      renderHoy(await api('/ventas/hoy'));
    } catch (err) {
      const errores = err.errores || {};
      if (Object.keys(errores).length) Object.entries(errores).forEach(([k, m]) => mostrarErrorCampo(panel, k, m));
      else toast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  actualizarInfo();
  renderHoy(hoy);
}

function renderHoy({ ventas, resumen }) {
  document.getElementById('hoyResumen').textContent =
    `${fmtNum(resumen.transacciones)} cliente(s) · ${fmtNum(resumen.unidades)} unidades · ${fmtBs(resumen.importe)}`;
  document.getElementById('listaHoy').innerHTML = ventas.length ? `
    <div class="tabla-wrap">
      <table>
        <thead><tr><th>Hora</th><th>Producto</th><th class="num">Cant.</th><th class="num">Importe</th></tr></thead>
        <tbody>
          ${ventas.map((v) => `<tr>
            <td>${v.fecha_hora.slice(11, 16)}</td><td>${esc(v.producto)}</td>
            <td class="num">${v.cantidad}</td><td class="num">${fmtBs(v.importe)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
    ${resumen.transacciones > ventas.length ? `<p class="formula-nota">Mostrando las últimas ${ventas.length}.</p>` : ''}`
    : estadoVacio({ icono: 'receipt', titulo: 'Todavía no hay ventas hoy', texto: 'Registra la primera venta con el formulario.' });
}

/* ============================================================
   2. Historial con filtros
   ============================================================ */

async function tabHistorial(panel) {
  if (!caja.productos.length) caja.productos = await api('/inventarios');
  const f = caja.filtros;

  panel.innerHTML = `
    <form class="card filtros" id="formFiltros">
      <label class="campo"><span>Desde</span><input type="date" name="desde" value="${esc(f.desde)}" /><small class="error" data-error="desde"></small></label>
      <label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${esc(f.hasta)}" /><small class="error" data-error="hasta"></small></label>
      <label class="campo"><span>Producto</span>
        <select name="producto_id" class="select select-ancho">
          <option value="">Todos los productos</option>
          ${caja.productos.map((p) => `<option value="${p.id}" ${String(p.id) === String(f.producto_id) ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}
        </select>
      </label>
      <div class="filtros-botones">
        <button type="submit" class="btn btn-primario">${ico('filter')} Filtrar</button>
        <button type="button" class="btn" id="btnLimpiar">Limpiar</button>
      </div>
    </form>
    <div id="resHistorial"></div>`;

  const form = document.getElementById('formFiltros');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    caja.filtros = Object.fromEntries(new FormData(form));
    cargarHistorial(panel);
  });
  document.getElementById('btnLimpiar').addEventListener('click', () => {
    caja.filtros = { desde: '', hasta: '', producto_id: '' };
    tabHistorial(panel);
  });
  await cargarHistorial(panel);
}

async function cargarHistorial(panel) {
  limpiarErroresForm(panel);
  const cont = document.getElementById('resHistorial');
  const qs = new URLSearchParams({ ...caja.filtros, limite: 500 });
  [...qs.keys()].forEach((k) => { if (!qs.get(k)) qs.delete(k); });

  let r;
  try { r = await api('/ventas?' + qs); } catch (err) {
    Object.entries(err.errores || {}).forEach(([k, m]) => mostrarErrorCampo(panel, k, m));
    cont.innerHTML = `<div class="aviso aviso-peligro">${ico('alert-triangle')} <div>${esc(err.message)}</div></div>`;
    return;
  }
  const { ventas, resumen } = r;

  cont.innerHTML = `
    <div class="grid grid-kpi">
      <div class="card kpi" style="--color:${COLOR.primario}"><span class="kpi-ico">${ico('users')}</span><span class="kpi-label">Transacciones (clientes)</span><span class="kpi-valor">${fmtNum(resumen.transacciones)}</span></div>
      <div class="card kpi" style="--color:${COLOR.morado}"><span class="kpi-ico">${ico('package')}</span><span class="kpi-label">Unidades vendidas</span><span class="kpi-valor">${fmtNum(resumen.unidades)}</span></div>
      <div class="card kpi" style="--color:var(--warning)"><span class="kpi-ico">${ico('wallet')}</span><span class="kpi-label">Importe (a costo)</span><span class="kpi-valor">${fmtBs(resumen.importe)}</span></div>
    </div>
    <div class="card">
      <h2>Ventas</h2>
      <p class="sub">${resumen.transacciones > ventas.length
        ? `Mostrando las ${fmtNum(ventas.length)} más recientes de ${fmtNum(resumen.transacciones)}. Usa los filtros para acotar.`
        : `${fmtNum(ventas.length)} venta(s).`}</p>
      ${ventas.length ? `
      <div class="tabla-wrap">
        <table>
          <thead><tr><th>#</th><th>Fecha y hora</th><th>Producto</th><th class="num">Cantidad</th><th class="num">Importe (a costo)</th></tr></thead>
          <tbody>
            ${ventas.map((v) => `<tr>
              <td>${v.id}</td><td>${fmtFechaHora(v.fecha_hora)}</td><td>${esc(v.producto)}</td>
              <td class="num">${v.cantidad}</td><td class="num">${fmtBs(v.importe)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>` : estadoVacio({ icono: 'search-x', titulo: 'Sin resultados', texto: 'No hay ventas con estos filtros. Prueba con otro rango de fechas o con otro producto.' })}
    </div>`;
}

/* ============================================================
   3. Demanda real → actualizar d
   ============================================================ */

async function tabDemanda(panel) {
  const r = await api(`/ventas/demanda?dias=${caja.dias}`);
  const ej = r.productos.find((p) => p.unidades_periodo > 0);

  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>${S('¿Cuánto vendes al año en realidad?', 'Demanda real a partir de las ventas')}</h2>
          <p class="sub">${textoPeriodo(r)}</p>
        </div>
        <div class="acciones-fila sin-margen">
          ${selectorDias('selDiasDem')}
          <button class="btn btn-primario" id="btnActTodos">${ico('refresh-cw')} ${S('Usar mis ventas reales en todos', 'Actualizar demanda d con datos reales')}</button>
        </div>
      </div>

      <div class="tabla-wrap">
        <table class="${esSimple() ? 'tabla-simple' : ''}">
          <thead><tr>
            <th>Producto</th>
            <th class="num">Unidades (${r.dias} d)</th>
            ${esSimple() ? `
            <th class="num"><span class="th-ayuda">Ventas al año (registrado) ${ayuda('demanda')}</span></th>
            <th class="num"><span class="th-ayuda">Ventas al año (según ventas) ${ayuda('demandaReal')}</span></th>
            <th class="num">Diferencia</th>
            <th class="num"><span class="th-ayuda">Cantidad ideal a pedir ${ayuda('cantidad')}</span></th>
            <th class="num"><span class="th-ayuda">Pedir cuando queden ${ayuda('reorden')}</span></th>` : `
            <th class="num">d actual</th>
            <th class="num">d real</th>
            <th class="num">Diferencia</th>
            <th class="num">Q* actual → real</th>
            <th class="num">R actual → real</th>`}
            <th class="acciones"></th>
          </tr></thead>
          <tbody>
            ${r.productos.map((p) => {
              const igual = p.d_real === p.d_actual;
              const dif = p.diferencia_pct;
              return `<tr>
                <td><div class="celda-producto">${esc(p.nombre)}<span>${esc(p.categoria)}</span></div></td>
                <td class="num">${fmtNum(p.unidades_periodo)}</td>
                <td class="num">${fmtNum(p.d_actual)}</td>
                <td class="num"><strong>${fmtNum(p.d_real)}</strong></td>
                <td class="num">${dif === null ? '—' : `<span class="${Math.abs(dif) < 0.5 ? '' : dif < 0 ? 'texto-peligro' : 'texto-ok'}">${dif > 0 ? '+' : ''}${esSimple() ? Math.round(dif) : fmt(dif, 1)} %</span>`}</td>
                ${esSimple() ? `
                <td class="num">${fmtEntero(p.Q_actual)} → ${p.Q_real === null ? '—' : `<strong>${fmtEntero(p.Q_real)}</strong>`}</td>
                <td class="num">${fmtNum(Math.floor(p.R_actual + 1e-9))} → ${p.R_real === null ? '—' : `<strong>${fmtNum(Math.floor(p.R_real + 1e-9))}</strong>`}</td>` : `
                <td class="num">${fmt(p.Q_actual, 1)} → ${p.Q_real === null ? '—' : `<strong>${fmt(p.Q_real, 1)}</strong>`}</td>
                <td class="num">${fmt(p.R_actual, 1)} → ${p.R_real === null ? '—' : `<strong>${fmt(p.R_real, 1)}</strong>`}</td>`}
                <td class="acciones">${p.d_real > 0
                  ? `<button class="btn btn-chico" data-act="${p.id}" ${igual ? 'disabled' : ''}>${igual ? 'Al día' : 'Actualizar'}</button>`
                  : '<span class="formula-nota">Sin ventas</span>'}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>

      <div class="grid grid-formulas">
        ${formula(L`d_{real} = \dfrac{\text{unidades vendidas en } n \text{ días}}{n} \times 365`,
          ej ? L`d_{real} = \dfrac{${tex(ej.unidades_periodo, 0)}}{${r.dias}} \times 365 = ${tex(ej.d_real, 0)}\ \text{u/año}` : null,
          ej ? `Ejemplo con ${esc(ej.nombre)}. Se redondea a unidades enteras.` : '')}
        ${formula(L`Q^* = \sqrt{\dfrac{2\,d_{real}\,K}{h}}, \qquad R = \dfrac{d_{real}}{365}\,L`, null,
          'Al actualizar d, el EOQ y el punto de reorden del módulo de Inventarios se recalculan con la demanda observada.')}
      </div>
    </div>`;

  renderTex(panel);

  document.getElementById('selDiasDem').addEventListener('change', (e) => {
    caja.dias = Number(e.target.value);
    tabDemanda(panel);
  });

  panel.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () =>
    actualizarDemandas([Number(b.dataset.act)], r, panel)));

  document.getElementById('btnActTodos').addEventListener('click', () => actualizarDemandas(null, r, panel));
}

async function actualizarDemandas(ids, datos, panel) {
  const afectados = datos.productos.filter((p) => (ids === null || ids.includes(p.id)) && p.d_real > 0 && p.d_real !== p.d_actual);
  if (!afectados.length) return toast('La demanda ya está actualizada.');

  const ok = await confirmar({
    titulo: S('Usar mis ventas reales', 'Actualizar demanda anual d'),
    mensaje: `
      <p>Se reemplazará la demanda anual de <strong>${afectados.length}</strong> producto(s) por la demanda observada
        en los últimos ${datos.dias} días:</p>
      <div class="tabla-wrap"><table>
        <thead><tr><th>Producto</th><th class="num">${S('Registrado', 'd actual')}</th><th class="num">${S('Según ventas', 'd real')}</th></tr></thead>
        <tbody>${afectados.map((p) => `<tr><td>${esc(p.nombre)}</td><td class="num">${fmtNum(p.d_actual)}</td><td class="num"><strong>${fmtNum(p.d_real)}</strong></td></tr>`).join('')}</tbody>
      </table></div>
      <p class="sub" style="margin-top:10px">${S('La cantidad ideal a pedir y el momento de pedir de estos productos se recalcularán.', 'El EOQ, N, T y R de estos productos cambiarán.')}</p>`,
    textoOk: 'Actualizar',
  });
  if (!ok) return;

  try {
    const r = await api('/ventas/demanda/actualizar', {
      method: 'POST', body: { ids: ids ?? afectados.map((p) => p.id), dias: datos.dias },
    });
    toast(`Demanda actualizada en ${r.actualizados.length} producto(s)`);
    if (r.omitidos.length) toast(`${r.omitidos.length} sin ventas, no se modificaron`, 'error');
    caja.productos = [];
    await tabDemanda(panel);
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ============================================================
   4. Tasa de llegadas λ por hora → Colas
   ============================================================ */

async function tabLlegadas(panel) {
  const r = await api(`/ventas/llegadas?dias=${caja.dias}`);
  if (!r.porHora.some((x) => x.hora === caja.horaSel)) caja.horaSel = r.pico?.hora ?? null;

  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>${S('¿Cuántos clientes llegan en cada hora?', 'Tasa de llegada de clientes λ por hora')}</h2>
          <p class="sub">${textoPeriodo(r)} Cada venta = un cliente.</p>
        </div>
        ${selectorDias('selDiasLl')}
      </div>
      ${r.total_clientes ? `
      <div class="grid grid-kpi grid-kpi-interno">
        <div class="kpi kpi-plano" style="--color:${COLOR.peligro}"><span class="kpi-label">${S('Hora con más clientes', 'Hora pico')}</span>
          <span class="kpi-valor">${franja(r.pico.hora)}</span></div>
        <div class="kpi kpi-plano" style="--color:${COLOR.peligro}"><span class="kpi-label">${S('Clientes por hora a esa hora', 'λ en hora pico')}</span>
          <span class="kpi-valor">${S(fmtClientesHora(r.pico.lambda), fmt(r.pico.lambda, 2))} <small>clientes/h</small></span></div>
        <div class="kpi kpi-plano" style="--color:${COLOR.primario}"><span class="kpi-label">${S(`Promedio en el día (${r.horas_atencion} h abiertas)`, `λ promedio (${r.horas_atencion} h de atención)`)}</span>
          <span class="kpi-valor">${S(fmtClientesHora(r.lambda_promedio), fmt(r.lambda_promedio, 2))} <small>clientes/h</small></span></div>
        <div class="kpi kpi-plano" style="--color:${COLOR.acento}"><span class="kpi-label">Clientes en el período</span>
          <span class="kpi-valor">${fmtNum(r.total_clientes)}</span></div>
      </div>
      <div class="chart-box chart-alto"><canvas id="gLambda"></canvas></div>
      <p class="formula-nota">${S('Toca una barra para elegir una hora y ver cuántas cajas abrir. En rojo, la hora con más clientes.',
        'Haz clic en una barra para elegir la franja que se enviará a Colas. La barra roja es la hora pico.')}</p>

      <div class="enviar-colas" id="enviarColas"></div>

      <div class="grid grid-formulas">
        ${formula(L`\lambda_h = \dfrac{\text{clientes que llegaron en la franja } h}{n \text{ días observados}}`,
          L`\lambda_{${r.pico.hora}} = \dfrac{${r.pico.clientes}}{${r.dias}} = ${tex(r.pico.lambda, 3)}\ \text{clientes/h}`,
          'Ejemplo con la hora pico. Se asume que las llegadas siguen un proceso de Poisson con tasa λ constante dentro de cada franja de una hora.')}
        ${formula(L`\bar\lambda = \dfrac{\text{total de clientes}}{n \cdot \text{horas de atención}}`,
          L`\bar\lambda = \dfrac{${r.total_clientes}}{${r.dias} \times ${r.horas_atencion}} = ${tex(r.lambda_promedio, 3)}\ \text{clientes/h}`,
          'λ promedio de todo el horario. Para dimensionar las cajas conviene analizar la hora pico.')}
      </div>` : estadoVacio({ icono: 'clock', titulo: 'Sin ventas en el período', texto: 'Registra ventas o elige un período más largo para estimar λ.' })}
    </div>

    ${r.total_clientes ? `
    <div class="card seccion">
      <h2>Detalle por franja horaria</h2>
      <div class="tabla-wrap">
        <table>
          <thead><tr><th>${S('Hora', 'Franja')}</th><th class="num">Clientes (${r.dias} d)</th><th class="num">${S('Clientes por hora', 'λ (clientes/h)')}</th><th class="acciones"></th></tr></thead>
          <tbody>
            ${r.porHora.map((x) => `<tr class="${x.hora === r.pico.hora ? 'fila-pico' : ''}">
              <td>${franja(x.hora)} ${x.hora === r.pico.hora ? '<span class="badge badge-peligro">Pico</span>' : ''}</td>
              <td class="num">${fmtNum(x.clientes)}</td>
              <td class="num"><strong>${S(x.clientes ? fmtClientesHora(x.lambda) : '0', fmt(x.lambda, 3))}</strong></td>
              <td class="acciones">${x.clientes
                ? `<button class="btn btn-chico" data-colas="${x.hora}">${ico('users')} ${S('Ver cajas', 'Analizar')}</button>` : ''}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>` : ''}`;

  document.getElementById('selDiasLl').addEventListener('change', (e) => {
    caja.dias = Number(e.target.value);
    tabLlegadas(panel);
  });
  if (!r.total_clientes) return;

  renderTex(panel);
  panel.querySelectorAll('[data-colas]').forEach((b) => b.addEventListener('click', () =>
    enviarAColas(r.porHora.find((x) => x.hora === Number(b.dataset.colas)), r)));

  const colores = () => r.porHora.map((x) =>
    x.hora === r.pico.hora ? COLOR.peligro : x.hora === caja.horaSel ? COLOR.suaveFuerte : COLOR.suave);

  const g = nuevoGrafico('gLambda', {
    type: 'bar',
    data: {
      labels: r.porHora.map((x) => `${String(x.hora).padStart(2, '0')}:00`),
      datasets: [{
        label: S('Clientes por hora', 'λ (clientes/h)'), data: r.porHora.map((x) => x.lambda),
        backgroundColor: colores(), borderRadius: 6,
        borderColor: r.porHora.map((x) => (x.hora === caja.horaSel ? COLOR.suaveFuerte : 'transparent')),
        borderWidth: 2,
      }],
    },
    options: {
      onClick: (evt, els) => {
        if (!els.length) return;
        caja.horaSel = r.porHora[els[0].index].hora;
        g.data.datasets[0].backgroundColor = colores();
        g.data.datasets[0].borderColor = r.porHora.map((x) => (x.hora === caja.horaSel ? COLOR.suaveFuerte : 'transparent'));
        g.update();
        renderEnviar(r);
      },
      onHover: (evt, els) => { evt.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
      plugins: {
        tooltip: {
          callbacks: {
            title: (it) => franja(r.porHora[it[0].dataIndex].hora),
            label: (it) => {
              const x = r.porHora[it.dataIndex];
              return [S(`Unos ${fmt(x.lambda, 1)} clientes por hora`, `λ = ${fmt(x.lambda, 3)} clientes/h`), `${x.clientes} clientes en ${r.dias} días`];
            },
          },
        },
      },
      scales: {
        x: { grid: { display: false }, title: { display: true, text: 'Hora del día' } },
        y: { beginAtZero: true, grid: { color: COLOR.grid }, title: { display: true, text: S('Clientes por hora', 'λ (clientes por hora)') } },
      },
    },
  });

  renderEnviar(r);
}

function renderEnviar(r) {
  const x = r.porHora.find((h) => h.hora === caja.horaSel);
  const cont = document.getElementById('enviarColas');
  if (!x) { cont.innerHTML = ''; return; }
  cont.innerHTML = `
    <div>
      <div class="kpi-label">${S('Hora elegida', 'Franja seleccionada')} ${x.hora === r.pico.hora ? S('(la de más clientes)', '(hora pico)') : ''}</div>
      <div class="enviar-valor">${franja(x.hora)} · ${S(`${fmtClientesHora(x.lambda)} clientes por hora`, `λ = ${fmt(x.lambda, 3)} clientes/h`)}</div>
    </div>
    <button class="btn btn-primario" id="btnEnviarColas" ${x.clientes ? '' : 'disabled'}>${S('Ver cuántas cajas abrir', 'Analizar esta hora en Colas')} ${ico('arrow-right')}</button>`;
  document.getElementById('btnEnviarColas').addEventListener('click', () => enviarAColas(x, r));
}

function enviarAColas(x, r) {
  const qs = new URLSearchParams({
    lambda: x.lambda.toFixed(4), hora: x.hora, clientes: x.clientes, dias: r.dias,
  });
  location.hash = `#/colas?${qs}`;
}
