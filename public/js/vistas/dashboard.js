/* ============================================================
   Dashboard principal — todo calculado con los datos de la BD
   ============================================================ */

const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const etiquetaDia = (iso, esHoy) => {
  if (esHoy) return 'Hoy';
  const d = new Date(`${iso}T12:00:00`);
  return `${DIAS_SEMANA[d.getDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
};

vistas.dashboard = async function () {
  const r = await api('/dashboard/resumen');
  if (esSimple()) return dashboardSimple(r);
  const { porReponer, inventario: inv, ventas, top, colas: cq } = r;
  const hoy = ventas.hoy;
  const rec = cq.recomendada;

  $contenido.innerHTML = `
    <!-- KPIs -->
    <div class="grid grid-kpi grid-kpi-3">
      <div class="card kpi" style="--color:${COLOR.primario}">
        <span class="kpi-ico">${ico('receipt')}</span><span class="kpi-label">Ventas de hoy</span>
        <span class="kpi-valor">${fmtBs(hoy.importe)}</span>
        <span class="kpi-pie">${fmtNum(hoy.transacciones)} cliente(s) · ${fmtNum(hoy.unidades)} unidades</span>
      </div>
      <div class="card kpi" style="--color:${COLOR.acento}">
        <span class="kpi-ico">${ico('trending-up')}</span><span class="kpi-label">Ganancia de hoy ${ayuda('ganancia')}</span>
        <span class="kpi-valor">${fmtBs(hoy.ganancia)}</span>
        <span class="kpi-pie">${hoy.importe ? `${fmt((hoy.ganancia / hoy.importe) * 100, 1)} % de lo vendido` : 'sin ventas todavía'}</span>
      </div>
      <div class="card kpi" style="--color:${COLOR.morado}">
        <span class="kpi-ico">${ico('calendar-days')}</span><span class="kpi-label">Ventas últimos 7 días</span>
        <span class="kpi-valor">${fmtBs(ventas.semana.importe)}</span>
        <span class="kpi-pie">${fmtNum(ventas.semana.transacciones)} clientes · ${fmtNum(ventas.semana.unidades)} unidades</span>
      </div>
      <div class="card kpi" style="--color:${COLOR.acento}">
        <span class="kpi-ico">${ico('wallet')}</span><span class="kpi-label">Ganancia últimos 7 días ${ayuda('ganancia')}</span>
        <span class="kpi-valor">${fmtBs(ventas.semana.ganancia)}</span>
        <span class="kpi-pie">${ventas.semana.importe ? `${fmt((ventas.semana.ganancia / ventas.semana.importe) * 100, 1)} % de lo vendido` : 'sin ventas'}</span>
      </div>
      <div class="card kpi" style="--color:${COLOR.acento}">
        <span class="kpi-ico">${ico('piggy-bank')}</span><span class="kpi-label">Ahorro anual con EOQ</span>
        <span class="kpi-valor">${fmtBs(inv.ahorro)}</span>
        <span class="kpi-pie">${fmt(inv.ahorro_pct_variable, 1)} % menos en costos de pedir + mantener</span>
      </div>
      <div class="card kpi" style="--color:${porReponer.length ? COLOR.peligro : COLOR.acento}">
        <span class="kpi-ico">${ico('package-search')}</span><span class="kpi-label">Productos por reabastecer</span>
        <span class="kpi-valor">${porReponer.length} <small>de ${r.total_productos}</small></span>
        <span class="kpi-pie">${porReponer.length ? 'stock ≤ punto de reorden R' : 'todo el stock está sobre R'}</span>
      </div>
    </div>

    <div class="grid grid-2">
      <!-- Reabastecer -->
      <div class="card" id="cardReponer">
        <div class="card-header">
          <div>
            <h2>Productos por reabastecer</h2>
            <p class="sub">Stock actual ≤ punto de reorden R = (d/365)·L. Ordenados del más crítico al menos crítico.</p>
          </div>
          <a class="btn btn-chico" href="#/inventarios/productos">${ico('package')} Ver inventario</a>
        </div>
        ${porReponer.length ? `
        <ul class="lista-reponer">
          ${porReponer.map((p) => {
            const pct = Math.min(100, (p.stock / Math.max(p.R, 0.0001)) * 100);
            return `
            <li>
              <div class="reponer-info">
                <div class="reponer-nombre">${esc(p.nombre)} <span class="badge badge-peligro">PEDIR YA</span> ${badgePedido(p)}</div>
                <div class="barra-stock" title="Stock respecto a R"><span style="width:${pct}%"></span></div>
                <div class="reponer-datos">Stock <strong>${fmtNum(p.stock)}</strong> · R = ${fmt(p.R, 1)} · pedir Q* ≈ <strong>${fmtNum(Math.round(p.Q))} u</strong></div>
              </div>
              <div class="reponer-acciones">
                ${p.pedido_pendiente ? '' : `<button class="btn btn-chico btn-primario" data-pedido="${p.id}">${ico('truck')} Registrar pedido</button>`}
                <a class="btn btn-chico" href="#/inventarios/productos?id=${p.id}">Ver ${ico('arrow-right')}</a>
              </div>
            </li>`;
          }).join('')}
        </ul>` : estadoVacio({ icono: 'check-circle-2', ok: true, titulo: 'Todo en orden', texto: 'Ningún producto está en su punto de reorden.' })}
      </div>

      <!-- Colas en hora pico -->
      <div class="card" id="cardColas">
        <div class="card-header">
          <div>
            <h2>Atención en caja en la hora pico</h2>
            <p class="sub">${cq.hay_datos ? `Calculado con las ventas de los últimos ${cq.dias} días completos (cada ticket = un cliente).` : ''}</p>
          </div>
          ${cq.hay_datos ? `<a class="btn btn-chico" href="#/colas?lambda=${cq.lambda.toFixed(4)}&hora=${cq.hora}&clientes=${cq.clientes}&dias=${cq.dias}">Analizar en Colas ${ico('arrow-right')}</a>` : ''}
        </div>
        ${cq.hay_datos ? `
        <div class="grid grid-mini">
          <div class="mini"><span>Hora pico</span><strong>${franja(cq.hora)}</strong></div>
          <div class="mini"><span>λ en la hora pico</span><strong>${fmt(cq.lambda, 2)} <small>clientes/h</small></strong></div>
          <div class="mini destacado"><span>Cajas recomendadas</span><strong>${cq.s_recomendado ?? '—'}</strong>
            <small>hoy hay ${cq.s_actual}</small></div>
          <div class="mini destacado"><span>Espera promedio W<sub>q</sub></span>
            <strong>${rec ? fmtTiempo(rec.Wq) : '—'}</strong><small>con ${cq.s_recomendado ?? '—'} caja(s)</small></div>
        </div>
        <div class="chart-box chart-chico"><canvas id="gPico"></canvas></div>
        <p class="formula-nota">${textoColasDash(cq)}</p>` : estadoVacio({ icono: 'clock', titulo: 'Sin datos de llegadas', texto: 'No hay ventas en los últimos 30 días para estimar λ.' })}
      </div>
    </div>

    <div class="grid grid-2">
      ${cardVentasSemana()}
      ${cardTop5(top)}
    </div>

    <!-- Inventario EOQ vs actual -->
    <div class="card" id="cardAhorro">
      <div class="card-header">
        <div>
          <h2>Costo anual del inventario: política EOQ vs. política actual</h2>
          <p class="sub">Política actual: cada producto se pide en lotes fijos de 1 mes de demanda (Q = d/12, 12 pedidos al año).
            Política EOQ: Q* = √(2dK/h). Se usa la demanda anual d guardada de cada producto.</p>
        </div>
      </div>
      <div class="grid grid-comparacion">
        <div class="tabla-wrap">
          <table class="tabla-costos">
            <thead><tr><th></th><th class="num">Actual (1 mes)</th><th class="num">EOQ</th><th class="num">Diferencia</th></tr></thead>
            <tbody>
              ${filaComp('Costo de compra d·c', inv.actual.compra, inv.eoq.compra)}
              ${filaComp('Costo de pedir (d/Q)·K', inv.actual.pedir, inv.eoq.pedir)}
              ${filaComp('Costo de mantener h·Q/2', inv.actual.mantener, inv.eoq.mantener)}
              <tr class="fila-total"><td>Costo total anual</td><td class="num">${fmtBs(inv.actual.total)}</td><td class="num">${fmtBs(inv.eoq.total)}</td>
                <td class="num texto-ok">−${fmtBs(inv.ahorro)}</td></tr>
            </tbody>
          </table>
          <div class="conclusion">${ico('piggy-bank')} Con la política EOQ el minimarket ahorra <strong>${fmtBs(inv.ahorro)} al año</strong>
            (${fmt(inv.ahorro_pct_total, 2)} % del costo total; <strong>${fmt(inv.ahorro_pct_variable, 1)} %</strong> de los costos de pedir y mantener,
            que son los únicos que dependen de Q).</div>
          ${formula(L`CT(Q) = d\,c + \dfrac{d}{Q}K + \dfrac{hQ}{2}, \qquad Q_{actual} = \dfrac{d}{12}, \qquad Q^* = \sqrt{\dfrac{2dK}{h}}`)}
        </div>
        <div>
          <div class="chart-box chart-alto"><canvas id="gPolitica"></canvas></div>
          <p class="formula-nota">Costo de pedir + mantener por producto (Bs/año). El costo de compra es igual en ambas políticas.</p>
        </div>
      </div>
    </div>`;

  renderTex($contenido);
  enlazarPedidosDashboard(porReponer);
  graficosDashboard(r);
};

function enlazarPedidosDashboard(porReponer) {
  $contenido.querySelectorAll('[data-pedido]').forEach((b) => b.addEventListener('click', () =>
    registrarPedido(porReponer.find((x) => x.id === Number(b.dataset.pedido)), navegar)));
}

/* ============================================================
   Modo simple: frases de acción para el administrador
   ============================================================ */

function dashboardSimple(r) {
  const { porReponer, inventario: inv, ventas, top, colas: cq } = r;
  const hoy = ventas.hoy;
  const n = porReponer.length;

  $contenido.innerHTML = `
    <div class="grid grid-kpi grid-kpi-3">
      <div class="card kpi" style="--color:${COLOR.primario}">
        <span class="kpi-ico">${ico('receipt')}</span><span class="kpi-label">Ventas de hoy</span>
        <span class="kpi-valor">${fmtBs(hoy.importe)}</span>
        <span class="kpi-pie">${fmtNum(hoy.transacciones)} cliente${hoy.transacciones === 1 ? '' : 's'} · ${fmtNum(hoy.unidades)} unidades</span>
      </div>
      <div class="card kpi" style="--color:${COLOR.acento}">
        <span class="kpi-ico">${ico('trending-up')}</span><span class="kpi-label">Ganancia de hoy ${ayuda('ganancia')}</span>
        <span class="kpi-valor">${fmtBs(hoy.ganancia)}</span>
        <span class="kpi-pie">${hoy.transacciones ? `de ${fmtBs(hoy.importe)} vendidos` : 'todavía no hay ventas hoy'}</span>
      </div>
      <div class="card kpi" style="--color:${COLOR.morado}">
        <span class="kpi-ico">${ico('calendar-days')}</span><span class="kpi-label">Ventas de los últimos 7 días</span>
        <span class="kpi-valor">${fmtBs(ventas.semana.importe)}</span>
        <span class="kpi-pie">${fmtNum(ventas.semana.transacciones)} clientes · ${fmtNum(ventas.semana.unidades)} unidades</span>
      </div>
      <div class="card kpi" style="--color:${COLOR.acento}">
        <span class="kpi-ico">${ico('wallet')}</span><span class="kpi-label">Ganancia de los últimos 7 días ${ayuda('ganancia')}</span>
        <span class="kpi-valor">${fmtBs(ventas.semana.ganancia)}</span>
        <span class="kpi-pie">de ${fmtBs(ventas.semana.importe)} vendidos</span>
      </div>

      <div class="card kpi" style="--color:${COLOR.acento}">
        <span class="kpi-ico">${ico('piggy-bank')}</span><span class="kpi-label">Puedes ahorrar al año ${ayuda('ahorro')}</span>
        <span class="kpi-valor">${fmtBsSimple(inv.ahorro)}</span>
        <span class="kpi-pie">pidiendo siempre la cantidad ideal</span>
      </div>
      <div class="card kpi" style="--color:${n ? COLOR.peligro : COLOR.acento}">
        <span class="kpi-ico">${ico('package-search')}</span><span class="kpi-label">Productos por agotarse</span>
        <span class="kpi-valor">${n} <small>de ${r.total_productos}</small></span>
        <span class="kpi-pie">${n ? 'mira la lista para saber cuánto pedir' : 'todo tu stock está bien'}</span>
      </div>
    </div>

    <div class="grid grid-2">
      <div class="card" id="cardReponer">
        <div class="card-header">
          <div>
            <h2>${n ? `Tienes ${n} producto${n > 1 ? 's' : ''} por agotarse` : 'Tu stock está bien'}</h2>
            <p class="sub">${n ? 'Del más urgente al menos urgente. Cuando llegue la mercadería, registra el pedido.' : ''}</p>
          </div>
          <a class="btn btn-chico" href="#/inventarios/productos">${ico('package')} Ver inventario</a>
        </div>
        ${n ? `
        <ul class="lista-reponer">
          ${porReponer.map((p) => {
            const pct = Math.min(100, (p.stock / Math.max(p.R, 0.0001)) * 100);
            return `
            <li>
              <div class="reponer-info">
                <div class="reponer-nombre"><span><strong>${esc(p.nombre)}</strong>: ${p.stock > 0 ? `quedan ${fmtNum(p.stock)}` : 'no queda nada'}${p.pedido_pendiente ? '' : `, pide ${fmtEntero(p.Q)} unidades`}</span>
                  <span class="badge ${p.stock > 0 ? 'badge-peligro' : 'badge-agotado'}">${p.stock > 0 ? 'Pedir ya' : 'Agotado'}</span> ${badgePedido(p)}</div>
                <div class="barra-stock" title="Stock que queda antes de quedarte sin producto"><span style="width:${pct}%"></span></div>
              </div>
              ${p.pedido_pendiente ? `<a class="btn btn-chico" href="#/pedidos">${ico('truck')} Ver pedido</a>`
                : `<button class="btn btn-chico btn-primario" data-pedido="${p.id}">${ico('truck')} Registrar pedido</button>`}
            </li>`;
          }).join('')}
        </ul>` : estadoVacio({ icono: 'check-circle-2', ok: true, titulo: 'Todo en orden', texto: 'Ningún producto necesita pedido por ahora.' })}
      </div>

      <div class="card" id="cardColas">
        <div class="card-header">
          <div>
            <h2>Atención en caja</h2>
            <p class="sub">${cq.hay_datos ? `Según tus ventas de los últimos ${cq.dias} días.` : ''}</p>
          </div>
          ${cq.hay_datos ? `<a class="btn btn-chico" href="#/colas?lambda=${cq.lambda.toFixed(4)}&hora=${cq.hora}&clientes=${cq.clientes}&dias=${cq.dias}">Ver detalle ${ico('arrow-right')}</a>` : ''}
        </div>
        ${cq.hay_datos ? `
        <p class="frase-accion">${fraseColasSimple(cq)}</p>
        <div class="grid grid-mini">
          <div class="mini"><span>Hora con más clientes</span><strong>${franja(cq.hora)}</strong></div>
          <div class="mini"><span>Clientes por hora ${ayuda('llegadas')}</span><strong>${fmtClientesHora(cq.lambda)}</strong></div>
          <div class="mini destacado"><span>Cajas recomendadas ${ayuda('cajasRec')}</span><strong>${cq.s_recomendado ?? '—'}</strong>
            <small>hoy tienes ${cq.s_actual}</small></div>
          <div class="mini destacado"><span>Espera promedio ${ayuda('espera')}</span>
            <strong>${cq.actual.inestable ? '—' : fmtDuracion(cq.actual.Wq)}</strong><small>con ${cajasAbiertas(cq.s_actual)}</small></div>
        </div>
        <div class="chart-box chart-chico"><canvas id="gPico"></canvas></div>
        <p class="formula-nota">Clientes por hora a lo largo del día. En rojo, la hora con más clientes.</p>` : estadoVacio({ icono: 'clock', titulo: 'Todavía no hay ventas', texto: 'Cuando registres ventas, aquí verás cuántos clientes llegan y cuántas cajas abrir.' })}
      </div>
    </div>

    <div class="grid grid-2">
      ${cardVentasSemana()}
      ${cardTop5(top)}
    </div>

    <div class="card" id="cardAhorro">
      <div class="card-header">
        <div>
          <h2>¿Cuánto ahorras pidiendo la cantidad ideal?</h2>
          <p class="sub">Comparado con pedir cada producto como un mes de ventas a la vez (12 pedidos al año).</p>
        </div>
      </div>
      <div class="grid grid-comparacion">
        <div>
          <div class="conclusion conclusion-grande">${ico('piggy-bank')} Si pides la cantidad ideal de cada producto ahorras
            <strong>${fmtBsSimple(inv.ahorro)} al año</strong>: gastas ${fmtPct(inv.ahorro_pct_variable / 100)} menos en hacer pedidos y guardar mercadería.</div>
          <div class="grid grid-mini seccion">
            <div class="mini"><span>Pedidos + guardar, como pides ahora</span><strong>${fmtBsSimple(inv.actual.variable)}</strong><small>al año</small></div>
            <div class="mini destacado"><span>Pedidos + guardar, con la cantidad ideal</span><strong>${fmtBsSimple(inv.eoq.variable)}</strong><small>al año</small></div>
          </div>
          ${verCalculo(`
            <div class="tabla-wrap">
              <table class="tabla-costos">
                <thead><tr><th></th><th class="num">Actual (1 mes)</th><th class="num">EOQ</th><th class="num">Diferencia</th></tr></thead>
                <tbody>
                  ${filaComp('Costo de compra d·c', inv.actual.compra, inv.eoq.compra)}
                  ${filaComp('Costo de pedir (d/Q)·K', inv.actual.pedir, inv.eoq.pedir)}
                  ${filaComp('Costo de mantener h·Q/2', inv.actual.mantener, inv.eoq.mantener)}
                  <tr class="fila-total"><td>Costo total anual</td><td class="num">${fmtBs(inv.actual.total)}</td><td class="num">${fmtBs(inv.eoq.total)}</td>
                    <td class="num texto-ok">−${fmtBs(inv.ahorro)}</td></tr>
                </tbody>
              </table>
            </div>
            ${formulaVisible(L`CT(Q) = d\,c + \dfrac{d}{Q}K + \dfrac{hQ}{2}, \qquad Q_{actual} = \dfrac{d}{12}, \qquad Q^* = \sqrt{\dfrac{2dK}{h}}`, null,
              'La «cantidad ideal» es el lote económico Q* (EOQ). El costo de compra d·c es igual en ambas formas de pedir.')}`)}
        </div>
        <div>
          <div class="chart-box chart-alto"><canvas id="gPolitica"></canvas></div>
          <p class="formula-nota">Gasto anual en hacer pedidos + guardar, por producto.</p>
        </div>
      </div>
    </div>`;

  renderTex($contenido);
  enlazarPedidosDashboard(porReponer);
  graficosDashboard(r);
}

function fraseColasSimple(cq) {
  const s = cq.s_actual;
  let t = `${momentoDelDia(cq.hora)} (${franja(cq.hora)}) ${fraseLlegadas(cq.lambda)}; `;
  t += cq.actual.inestable
    ? `con ${cajasAbiertas(s)} la fila crecería sin parar.`
    : `con ${cajasAbiertas(s)} el cliente espera en promedio ${fraseEspera(cq.actual.Wq)}.`;
  const rec = cq.recomendada;
  if (!rec) t += ' Ni con 6 cajas se alcanza a atender a todos: revisa el tiempo de atención.';
  else if (rec.s > s) t += ` A esa hora te conviene abrir ${cajasN(rec.s)}.`;
  else if (rec.s < s) t += ` Con ${cajasN(rec.s)} también alcanza y gastas menos.`;
  else t += ' Es la cantidad de cajas que más conviene.';
  return t;
}

function cardVentasSemana() {
  return `
      <!-- Ventas 7 días -->
      <div class="card" id="cardVentasSemana">
        <h2>Ventas de los últimos 7 días</h2>
        <p class="sub">Clientes atendidos, total vendido y ganancia por día, incluido hoy.</p>
        <div class="chart-box"><canvas id="gSemana"></canvas></div>
      </div>`;
}

function cardTop5(top) {
  return `
      <!-- Top 5 -->
      <div class="card" id="cardTop5">
        <h2>Top 5 productos más vendidos</h2>
        <p class="sub">Unidades vendidas en los últimos 30 días.</p>
        ${top.length ? `
        <ol class="top5">
          ${top.map((p, i) => `
            <li>
              <span class="top-pos">${i + 1}</span>
              <div class="top-info">
                <div class="top-nombre">${esc(p.nombre)}<span>${esc(p.categoria)}</span></div>
                <div class="barra-top"><span style="width:${(p.unidades / top[0].unidades) * 100}%"></span></div>
              </div>
              <div class="top-num"><strong>${fmtNum(p.unidades)} u</strong><span>${fmtBs(p.importe)}</span></div>
            </li>`).join('')}
        </ol>` : estadoVacio({ icono: 'bar-chart-3', titulo: 'Sin ventas recientes', texto: 'No hay ventas en los últimos 30 días.' })}
      </div>`;
}

function filaComp(nombre, a, b) {
  const dif = b - a;
  return `<tr><td>${nombre}</td><td class="num">${fmtBs(a)}</td><td class="num">${fmtBs(b)}</td>
    <td class="num ${Math.abs(dif) < 0.005 ? '' : dif < 0 ? 'texto-ok' : 'texto-peligro'}">${Math.abs(dif) < 0.005 ? '—' : `${dif < 0 ? '−' : '+'}${fmtBs(Math.abs(dif))}`}</td></tr>`;
}

function textoColasDash(cq) {
  const rec = cq.recomendada;
  if (!rec) return `${ico('alert-triangle')} Ni con 6 cajas el sistema es estable en la hora pico.`;
  const a = cq.actual;
  let t = `Modelo ${rec.modelo} con μ = ${fmt(cq.mu, 1)} clientes/h por caja. Con ${rec.s} caja(s): ρ = ${fmt(rec.rho * 100, 1)} %,
    L = ${fmt(rec.L, 2)} clientes, costo ${fmtBs(rec.costo.total)}/h.`;
  if (a.inestable) t += ` <span class="texto-peligro">Con las ${cq.s_actual} caja(s) actuales el sistema es inestable (ρ = ${fmt(a.rho, 2)}).</span>`;
  else if (cq.s_actual !== rec.s) t += ` Con las ${cq.s_actual} caja(s) actuales: W<sub>q</sub> = ${fmtTiempo(a.Wq)} y costo ${fmtBs(a.costo)}/h.`;
  else t += ' Coincide con la configuración actual.';
  return t;
}

function graficosDashboard({ ventas, inventario: inv, colas: cq }) {
  // Ventas 7 días: clientes (eje izq.) e importe (eje der.)
  nuevoGrafico('gSemana', {
    type: 'line',
    data: {
      labels: ventas.dias.map((d, i) => etiquetaDia(d.dia, i === 6)),
      datasets: [
        {
          label: 'Clientes', data: ventas.dias.map((d) => d.transacciones), yAxisID: 'y',
          borderColor: COLOR.primario, backgroundColor: COLOR.primario + '22', fill: true, cubicInterpolationMode: 'monotone', pointRadius: 4,
        },
        {
          label: 'Vendido (Bs)', data: ventas.dias.map((d) => d.importe), yAxisID: 'y2',
          borderColor: COLOR.naranja, backgroundColor: COLOR.naranja, borderDash: [5, 4], cubicInterpolationMode: 'monotone', pointRadius: 3,
        },
        {
          label: 'Ganancia (Bs)', data: ventas.dias.map((d) => d.ganancia), yAxisID: 'y2',
          borderColor: COLOR.acento, backgroundColor: COLOR.acento, cubicInterpolationMode: 'monotone', pointRadius: 3,
        },
      ],
    },
    options: {
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: true, position: 'bottom', labels: { boxWidth: 10 } },
        tooltip: { callbacks: { label: (it) => (it.datasetIndex ? `${it.dataset.label.replace(' (Bs)', '')}: ${fmtBs(it.parsed.y)}` : `Clientes: ${it.parsed.y}`) } },
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, grid: { color: COLOR.grid }, ticks: { precision: 0 }, title: { display: true, text: 'Clientes' } },
        y2: { beginAtZero: true, position: 'right', grid: { display: false }, title: { display: true, text: 'Bs' } },
      },
    },
  });

  // λ por hora con la hora pico resaltada
  if (cq.hay_datos) {
    nuevoGrafico('gPico', {
      type: 'bar',
      data: {
        labels: cq.por_hora.map((x) => String(x.hora).padStart(2, '0')),
        datasets: [{
          label: S('Clientes por hora', 'λ'), data: cq.por_hora.map((x) => x.lambda), borderRadius: 4,
          backgroundColor: cq.por_hora.map((x) => (x.hora === cq.hora ? COLOR.peligro : COLOR.suave)),
        }],
      },
      options: {
        plugins: { tooltip: { callbacks: { title: (it) => franja(cq.por_hora[it[0].dataIndex].hora), label: (it) => S(`Unos ${fmt(it.parsed.y, 1)} clientes por hora`, `λ = ${fmt(it.parsed.y, 3)} clientes/h`) } } },
        scales: {
          x: { grid: { display: false }, title: { display: true, text: 'Hora del día' } },
          y: { beginAtZero: true, grid: { color: COLOR.grid }, title: { display: true, text: S('Clientes por hora', 'λ (clientes/h)') } },
        },
      },
    });
  }

  // Política actual vs EOQ por producto
  const det = [...inv.detalle].sort((a, b) => b.ahorro - a.ahorro);
  nuevoGrafico('gPolitica', {
    type: 'bar',
    data: {
      labels: det.map((x) => x.nombre),
      datasets: [
        { label: S('Como pides ahora', 'Actual (1 mes)'), data: det.map((x) => x.actual.variable), backgroundColor: COLOR.neutro, borderRadius: 4 },
        { label: S('Cantidad ideal', 'EOQ'), data: det.map((x) => x.eoq.variable), backgroundColor: COLOR.acento, borderRadius: 4 },
      ],
    },
    options: {
      indexAxis: 'y',
      plugins: {
        legend: { display: true, position: 'bottom', labels: { boxWidth: 10 } },
        tooltip: {
          callbacks: {
            label: (it) => `${it.dataset.label}: ${fmtBs(it.parsed.x)}`,
            footer: (it) => `Ahorro: ${fmtBs(det[it[0].dataIndex].ahorro)}`,
          },
        },
      },
      scales: {
        x: { beginAtZero: true, grid: { color: COLOR.grid }, title: { display: true, text: 'Bs por año' } },
        y: { grid: { display: false }, ticks: { autoSkip: false } },
      },
    },
  });
}
