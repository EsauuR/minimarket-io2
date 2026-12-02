/* ============================================================
   Módulo Caja / Ventas — conecta Inventarios con Colas
   ============================================================ */

const caja = {
  tab: 'pos',
  productos: [],
  posProducto: null,                       // id seleccionado en el punto de venta
  carrito: [],
  filtros: { desde: '', hasta: '', producto_id: '' },
  dias: 30,                                // período de observación (demanda y λ)
  horaSel: null,                           // hora seleccionada en el gráfico de λ
};

const TABS_CAJA = [
  ['pos', 'Punto de venta', 'scan-barcode'],
  ['historial', 'Historial', 'history'],
  ['demanda', 'Demanda real', 'trending-up'],
  ['llegadas', 'Llegadas λ', 'clock'],
];

const franja = (h) => `${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00`;

vistas.caja = async function () {
  const sub = location.hash.split('/')[2];
  if (TABS_CAJA.some(([id]) => id === sub)) caja.tab = sub;

  $contenido.innerHTML = `
    <div class="tabs" role="tablist">
      ${TABS_CAJA.map(([id, txt, icono]) => `<button class="tab" data-tab="${id}" role="tab">${ico(icono)} ${txt}</button>`).join('')}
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
        <h2>Nuevo ticket</h2>
        <p class="sub">Agrega uno o varios productos. El ticket completo cuenta como un cliente atendido en caja.</p>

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

        <button type="button" class="btn" id="btnAgregarLinea">${ico('plus')} Agregar al ticket</button>
        <div id="posCarrito"></div>
        <div class="pos-total"><span>Total del ticket</span><strong id="posImporte">${fmtBs(0)}</strong></div>
        <button type="submit" class="btn btn-primario btn-grande" id="btnVender" disabled>${ico('check')} Registrar venta</button>
        <div id="posAviso"></div>
      </form>

      <div class="card">
        <div class="card-header">
          <div><h2>Tickets de hoy</h2><p class="sub" id="hoyResumen"></p></div>
        </div>
        <div id="listaHoy"></div>
      </div>
    </div>`;

  const $sel = document.getElementById('posProducto');
  const $cant = document.getElementById('posCantidad');
  const posAviso = document.getElementById('posAviso');

  const mostrarAvisoCarrito = (mensaje) => {
    posAviso.innerHTML = `<div class="aviso aviso-peligro aviso-compacto">${ico('alert-triangle')} <div>${esc(mensaje)}</div></div>`;
  };

  const renderCarrito = () => {
    const total = caja.carrito.reduce((suma, linea) => {
      const producto = caja.productos.find((p) => p.id === linea.producto_id);
      return suma + (producto ? producto.precio_venta * linea.cantidad : 0);
    }, 0);
    document.getElementById('posImporte').textContent = fmtBs(total);
    document.getElementById('btnVender').disabled = caja.carrito.length === 0;
    document.getElementById('posCarrito').innerHTML = caja.carrito.length ? `
      <div class="tabla-wrap">
        <table class="tabla-carrito">
          <thead><tr><th>Producto</th><th class="num">Cant.</th><th class="num">Precio</th><th class="num">Subtotal</th><th class="acciones"></th></tr></thead>
          <tbody>${caja.carrito.map((linea) => {
            const producto = caja.productos.find((p) => p.id === linea.producto_id);
            if (!producto) return '';
            return `<tr>
              <td>${esc(producto.nombre)}</td>
              <td class="num">${fmtNum(linea.cantidad)}</td>
              <td class="num">${fmtBs(producto.precio_venta)}</td>
              <td class="num">${fmtBs(producto.precio_venta * linea.cantidad)}</td>
              <td class="acciones"><button type="button" class="btn-icono peligro" data-quitar-producto="${producto.id}" aria-label="Quitar ${esc(producto.nombre)}" title="Quitar">${ico('x')}</button></td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>` : '<p class="formula-nota">Todavía no hay productos en el ticket.</p>';
  };

  const actualizarInfo = () => {
    const p = caja.productos.find((x) => x.id === Number($sel.value));
    caja.posProducto = p?.id ?? null;
    const agregado = caja.carrito.find((linea) => linea.producto_id === p?.id)?.cantidad || 0;
    const disponible = p ? Math.max(0, p.stock_actual - agregado) : 0;
    document.getElementById('posInfo').innerHTML = p ? `
      <div class="pos-info">
        <div><span>Stock</span><strong>${fmtNum(p.stock_actual)} u</strong></div>
        <div><span>Disponible para agregar</span><strong>${fmtNum(disponible)} u</strong></div>
        <div><span>Punto de reorden R</span><strong>${fmt(p.eoq.R, 1)} u</strong></div>
        <div><span>Precio de venta</span><strong>${fmtBs(p.precio_venta)}</strong></div>
        <div><span>Estado</span>${badgeEstado(p)}</div>
      </div>` : '';
    $cant.max = p ? disponible : '';
    document.getElementById('btnAgregarLinea').disabled = !p || disponible < 1;
  };

  $sel.addEventListener('change', () => { limpiarErroresForm(panel); posAviso.innerHTML = ''; actualizarInfo(); });
  $cant.addEventListener('input', () => { limpiarErroresForm(panel); posAviso.innerHTML = ''; actualizarInfo(); });
  panel.querySelectorAll('[data-paso]').forEach((b) => b.addEventListener('click', () => {
    $cant.value = Math.max(1, (parseInt($cant.value, 10) || 0) + Number(b.dataset.paso));
    actualizarInfo();
  }));

  document.getElementById('btnAgregarLinea').addEventListener('click', () => {
    limpiarErroresForm(panel);
    posAviso.innerHTML = '';
    const p = caja.productos.find((x) => x.id === Number($sel.value));
    const cantidad = Number($cant.value);
    if (!p) return mostrarErrorCampo(panel, 'producto_id', 'Selecciona un producto.');
    if (!Number.isInteger(cantidad) || cantidad < 1) {
      return mostrarErrorCampo(panel, 'cantidad', 'La cantidad debe ser un entero mayor o igual a 1.');
    }

    const existente = caja.carrito.find((linea) => linea.producto_id === p.id);
    const cantidadActual = existente?.cantidad || 0;
    if (cantidadActual + cantidad > p.stock_actual) {
      return mostrarAvisoCarrito(`Stock insuficiente para ${p.nombre}: quedan ${p.stock_actual - cantidadActual} unidad(es) disponibles.`);
    }
    if (existente) existente.cantidad += cantidad;
    else caja.carrito.push({ producto_id: p.id, cantidad });
    $cant.value = 1;
    renderCarrito();
    actualizarInfo();
  });

  document.getElementById('posCarrito').addEventListener('click', (evento) => {
    const boton = evento.target.closest('[data-quitar-producto]');
    if (!boton) return;
    caja.carrito = caja.carrito.filter((linea) => linea.producto_id !== Number(boton.dataset.quitarProducto));
    posAviso.innerHTML = '';
    renderCarrito();
    actualizarInfo();
  });

  document.getElementById('formVenta').addEventListener('submit', async (e) => {
    e.preventDefault();
    limpiarErroresForm(panel);
    posAviso.innerHTML = '';
    if (!caja.carrito.length) return mostrarAvisoCarrito('Agrega al menos un producto antes de registrar el ticket.');
    for (const linea of caja.carrito) {
      const producto = caja.productos.find((p) => p.id === linea.producto_id);
      if (!producto || linea.cantidad > producto.stock_actual) {
        return mostrarAvisoCarrito(`Stock insuficiente para ${producto?.nombre || 'un producto del ticket'}. Revisa la cantidad y vuelve a intentar.`);
      }
    }

    const btn = document.getElementById('btnVender');
    btn.disabled = true;
    try {
      const r = await api('/ventas', {
        method: 'POST',
        body: { lineas: caja.carrito.map((linea) => ({ ...linea })) },
      });
      toast(`Ticket #${r.ticket.id} registrado: ${r.ticket.lineas.length} producto(s)`);
      r.productos.forEach((actualizado) => {
        const producto = caja.productos.find((p) => p.id === actualizado.id);
        if (producto) Object.assign(producto, actualizado);
      });
      caja.carrito = [];
      caja.posProducto = (caja.productos.find((p) => p.stock_actual > 0) || caja.productos[0])?.id ?? null;
      $sel.innerHTML = caja.productos.map((producto) => `<option value="${producto.id}" ${producto.id === caja.posProducto ? 'selected' : ''}
        ${producto.stock_actual === 0 ? 'disabled' : ''}>${esc(producto.nombre)} — stock ${fmtNum(producto.stock_actual)}${producto.stock_actual === 0 ? ' (agotado)' : ''}</option>`).join('');
      $cant.value = 1;
      renderCarrito();
      actualizarInfo();
      const alertas = r.productos.filter((producto) => producto.pedir_ya);
      if (alertas.length) {
        posAviso.innerHTML = `<div class="aviso aviso-peligro aviso-compacto">${ico('alert-triangle')} <div><strong>PEDIR YA:</strong>
          ${alertas.map((producto) => `${esc(producto.nombre)} quedó con ${fmtNum(producto.stock_actual)} u (R = ${fmt(producto.eoq.R, 1)} u)`).join('; ')}.
          <a href="#/inventarios">Ver inventarios →</a></div></div>`;
      }
      renderHoy(await api('/ventas/hoy'));
    } catch (err) {
      mostrarAvisoCarrito(err.message);
    } finally {
      btn.disabled = caja.carrito.length === 0;
    }
  });

  renderCarrito();
  actualizarInfo();
  renderHoy(hoy);
}

function renderHoy({ ventas, resumen }) {
  document.getElementById('hoyResumen').textContent =
    `${fmtNum(resumen.transacciones)} cliente(s) · ${fmtNum(resumen.unidades)} unidades · ${fmtBs(resumen.importe)}`;
  document.getElementById('listaHoy').innerHTML = ventas.length ? `
    <div class="tabla-wrap">
      <table>
      <thead><tr><th>Ticket</th><th>Hora</th><th>Productos</th><th class="num">Unidades</th><th class="num">Total</th></tr></thead>
        <tbody>
          ${ventas.map((v) => `<tr>
          <td>#${v.id}</td><td>${v.fecha_hora.slice(11, 16)}</td><td>${lineasHtml(v.lineas)}</td>
          <td class="num">${fmtNum(v.unidades)}</td><td class="num">${fmtBs(v.importe)}</td></tr>`).join('')}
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
      <div class="card kpi" style="--color:var(--warning)"><span class="kpi-ico">${ico('wallet')}</span><span class="kpi-label">Importe (precio de venta)</span><span class="kpi-valor">${fmtBs(resumen.importe)}</span></div>
    </div>
    <div class="card">
      <h2>Tickets</h2>
      <p class="sub">${resumen.transacciones > ventas.length
        ? `Mostrando las ${fmtNum(ventas.length)} más recientes de ${fmtNum(resumen.transacciones)}. Usa los filtros para acotar.`
        : `${fmtNum(ventas.length)} venta(s).`}</p>
      ${ventas.length ? `
      <div class="tabla-wrap">
        <table>
          <thead><tr><th>Ticket</th><th>Fecha y hora</th><th>Productos</th><th class="num">Unidades</th><th class="num">Total</th></tr></thead>
          <tbody>
            ${ventas.map((v) => `<tr>
                <td>#${v.id}</td><td>${fmtFechaHora(v.fecha_hora)}</td><td>${lineasHtml(v.lineas)}</td>
                <td class="num">${fmtNum(v.unidades)}</td><td class="num">${fmtBs(v.importe)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>` : estadoVacio({ icono: 'search-x', titulo: 'Sin resultados', texto: 'No hay ventas con estos filtros. Prueba con otro rango de fechas o con otro producto.' })}
    </div>`;
}

function lineasHtml(lineas) {
  return `<div class="ticket-lineas">${lineas.map((linea) => `
    <div class="ticket-linea">
      <span>${esc(linea.producto)} × ${fmtNum(linea.cantidad)} <small>(${fmtBs(linea.precio_unitario)} c/u)</small></span>
      <strong>${fmtBs(linea.importe)}</strong>
    </div>`).join('')}</div>`;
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
          <h2>Demanda real a partir de las ventas</h2>
          <p class="sub">${textoPeriodo(r)}</p>
        </div>
        <div class="acciones-fila sin-margen">
          ${selectorDias('selDiasDem')}
          <button class="btn btn-primario" id="btnActTodos">${ico('refresh-cw')} Actualizar demanda d con datos reales</button>
        </div>
      </div>

      <div class="tabla-wrap">
        <table>
          <thead><tr>
            <th>Producto</th>
            <th class="num">Unidades (${r.dias} d)</th>
            <th class="num">d actual</th>
            <th class="num">d real</th>
            <th class="num">Diferencia</th>
            <th class="num">Q* actual → real</th>
            <th class="num">R actual → real</th>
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
                <td class="num">${dif === null ? '—' : `<span class="${Math.abs(dif) < 0.5 ? '' : dif < 0 ? 'texto-peligro' : 'texto-ok'}">${dif > 0 ? '+' : ''}${fmt(dif, 1)} %</span>`}</td>
                <td class="num">${fmt(p.Q_actual, 1)} → ${p.Q_real === null ? '—' : `<strong>${fmt(p.Q_real, 1)}</strong>`}</td>
                <td class="num">${fmt(p.R_actual, 1)} → ${p.R_real === null ? '—' : `<strong>${fmt(p.R_real, 1)}</strong>`}</td>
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
    titulo: 'Actualizar demanda anual d',
    mensaje: `
      <p>Se reemplazará la demanda anual de <strong>${afectados.length}</strong> producto(s) por la demanda observada
        en los últimos ${datos.dias} días:</p>
      <div class="tabla-wrap"><table>
        <thead><tr><th>Producto</th><th class="num">d actual</th><th class="num">d real</th></tr></thead>
        <tbody>${afectados.map((p) => `<tr><td>${esc(p.nombre)}</td><td class="num">${fmtNum(p.d_actual)}</td><td class="num"><strong>${fmtNum(p.d_real)}</strong></td></tr>`).join('')}</tbody>
      </table></div>
      <p class="sub" style="margin-top:10px">El EOQ, N, T y R de estos productos cambiarán.</p>`,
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
          <h2>Tasa de llegada de clientes λ por hora</h2>
          <p class="sub">${textoPeriodo(r)} Cada ticket = un cliente.</p>
        </div>
        ${selectorDias('selDiasLl')}
      </div>
      ${r.total_clientes ? `
      <div class="grid grid-kpi grid-kpi-interno">
        <div class="kpi kpi-plano" style="--color:${COLOR.peligro}"><span class="kpi-label">Hora pico</span>
          <span class="kpi-valor">${franja(r.pico.hora)}</span></div>
        <div class="kpi kpi-plano" style="--color:${COLOR.peligro}"><span class="kpi-label">λ en hora pico</span>
          <span class="kpi-valor">${fmt(r.pico.lambda, 2)} <small>clientes/h</small></span></div>
        <div class="kpi kpi-plano" style="--color:${COLOR.primario}"><span class="kpi-label">λ promedio (${r.horas_atencion} h de atención)</span>
          <span class="kpi-valor">${fmt(r.lambda_promedio, 2)} <small>clientes/h</small></span></div>
        <div class="kpi kpi-plano" style="--color:${COLOR.acento}"><span class="kpi-label">Clientes en el período</span>
          <span class="kpi-valor">${fmtNum(r.total_clientes)}</span></div>
      </div>
      <div class="chart-box chart-alto"><canvas id="gLambda"></canvas></div>
      <p class="formula-nota">Haz clic en una barra para elegir la franja que se enviará a Colas. La barra roja es la hora pico.</p>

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
          <thead><tr><th>Franja</th><th class="num">Clientes (${r.dias} d)</th><th class="num">λ (clientes/h)</th><th class="acciones"></th></tr></thead>
          <tbody>
            ${r.porHora.map((x) => `<tr class="${x.hora === r.pico.hora ? 'fila-pico' : ''}">
              <td>${franja(x.hora)} ${x.hora === r.pico.hora ? '<span class="badge badge-peligro">Pico</span>' : ''}</td>
              <td class="num">${fmtNum(x.clientes)}</td>
              <td class="num"><strong>${fmt(x.lambda, 3)}</strong></td>
              <td class="acciones">${x.clientes
                ? `<button class="btn btn-chico" data-colas="${x.hora}">${ico('users')} Analizar</button>` : ''}</td>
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
        label: 'λ (clientes/h)', data: r.porHora.map((x) => x.lambda),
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
              return [`λ = ${fmt(x.lambda, 3)} clientes/h`, `${x.clientes} clientes en ${r.dias} días`];
            },
          },
        },
      },
      scales: {
        x: { grid: { display: false }, title: { display: true, text: 'Hora del día' } },
        y: { beginAtZero: true, grid: { color: COLOR.grid }, title: { display: true, text: 'λ (clientes por hora)' } },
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
      <div class="kpi-label">Franja seleccionada ${x.hora === r.pico.hora ? '(hora pico)' : ''}</div>
      <div class="enviar-valor">${franja(x.hora)} · λ = ${fmt(x.lambda, 3)} clientes/h</div>
    </div>
    <button class="btn btn-primario" id="btnEnviarColas" ${x.clientes ? '' : 'disabled'}>Analizar esta hora en Colas ${ico('arrow-right')}</button>`;
  document.getElementById('btnEnviarColas').addEventListener('click', () => enviarAColas(x, r));
}

function enviarAColas(x, r) {
  const qs = new URLSearchParams({
    lambda: x.lambda.toFixed(4), hora: x.hora, clientes: x.clientes, dias: r.dias,
  });
  location.hash = `#/colas?${qs}`;
}
