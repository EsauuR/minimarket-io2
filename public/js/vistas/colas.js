/* ============================================================
   Módulo de Teoría de Colas — atención en cajas
   ============================================================ */

const colas = {
  sel: null,         // modo simple: { tipo: 'hora' | 'diahora', hora, dia }
  llegadas: null,    // modo simple: respuesta de /ventas/llegadas para la selección
  entrada: null,     // { lambda, tiempo_atencion_min, num_cajas, capacidad_maxima, costo_cajero_hora, costo_espera_cliente_hora }
  origen: '',        // de dónde viene λ
  resultado: null,
  timer: null,
};

const DESCRIPCION_MODELO = {
  'M/M/1': 'Llegadas Poisson, tiempos de atención exponenciales, <strong>1 caja</strong> y capacidad ilimitada.',
  'M/M/s': 'Llegadas Poisson, tiempos de atención exponenciales, <strong>s cajas en paralelo</strong> con una sola fila y capacidad ilimitada.',
  'M/M/1/K': 'Llegadas Poisson, tiempos exponenciales, <strong>1 caja</strong> y como máximo <strong>K clientes</strong> en el sistema; si está lleno, el cliente se va.',
  'M/M/s/K': 'Llegadas Poisson, tiempos exponenciales, <strong>s cajas</strong> y como máximo <strong>K clientes</strong> en el sistema; si está lleno, el cliente se va.',
};

const EXPLICACION_MODELO = {
  'M/M/1': 'En palabras sencillas: una caja atiende a todos los clientes que llegan; no hay límite para la fila.',
  'M/M/s': 'En palabras sencillas: varias cajas comparten una fila; los clientes pasan a la primera caja que se desocupa.',
  'M/M/1/K': 'En palabras sencillas: hay una caja y espacio limitado; al llenarse, los nuevos clientes no pueden entrar.',
  'M/M/s/K': 'En palabras sencillas: varias cajas comparten un espacio limitado; al llenarse, los nuevos clientes no pueden entrar.',
};

const fmtTiempo = (horas) => {
  const m = horas * 60;
  return m < 1 ? `${fmt(m, 2)} min <small>(${fmt(m * 60, 0)} s)</small>` : `${fmt(m, 2)} min`;
};

vistas.colas = async function () {
  const cfg = await api('/config-caja');
  const q = new URLSearchParams(location.hash.split('?')[1] || '');

  if (!colas.entrada) {
    colas.entrada = {
      lambda: '',
      tiempo_atencion_min: cfg.tiempo_atencion_min,
      num_cajas: cfg.num_cajas,
      capacidad_maxima: cfg.capacidad_maxima ?? '',
      costo_cajero_hora: cfg.costo_cajero_hora,
      costo_espera_cliente_hora: cfg.costo_espera_cliente_hora,
    };
  }

  if (esSimple()) return colasSimple(q);

  // λ enviado desde Caja / Ventas
  if (q.has('lambda') && Number(q.get('lambda')) > 0) {
    const h = Number(q.get('hora'));
    colas.entrada.lambda = Number(Number(q.get('lambda')).toFixed(4));
    colas.origen = `Desde Caja / Ventas: franja ${franja(h)} (${esc(q.get('clientes'))} clientes en ${esc(q.get('dias'))} días).`;
    history.replaceState(null, '', '#/colas'); // evita que recargar pise cambios manuales
  } else if (colas.entrada.lambda === '') {
    await usarHoraPico(false);
  }

  const e = colas.entrada;
  $contenido.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Parámetros del sistema de cajas</h2>
          <p class="sub" id="origenLambda">${colas.origen}</p>
        </div>
        <div class="acciones-fila sin-margen">
          <button class="btn" id="btnPico">${ico('flame')} Usar hora pico</button>
          <a class="btn" href="#/caja/llegadas">${ico('clock')} Elegir otra hora</a>
          <button class="btn btn-primario" id="btnGuardarCfg">${ico('save')} Guardar configuración</button>
        </div>
      </div>
      <form class="form-grid form-grid-4" id="formColas" novalidate>
        ${campoColas('lambda', 'Tasa de llegadas λ', 'clientes/h', e.lambda, 'min="0" step="any"', 'Cuántos clientes llegan en promedio por hora.')}
        ${campoColas('tiempo_atencion_min', 'Tiempo medio de atención', 'min', e.tiempo_atencion_min, 'min="0" step="any"', '<span id="notaMu"></span><br>Promedio de minutos que una caja ocupa para atender a un cliente.')}
        ${campoColas('num_cajas', 'Número de cajas s', 'cajas', e.num_cajas, 'min="1" max="20" step="1"', 'Cajas que atienden en paralelo y comparten la fila.')}
        ${campoColas('capacidad_maxima', 'Capacidad máxima K', 'clientes', e.capacidad_maxima, 'min="1" step="1" placeholder="∞ (sin límite)"', 'Máximo de clientes en fila y atención. Vacío significa sin límite.')}
        ${campoColas('costo_cajero_hora', 'Costo del cajero C<sub>s</sub>', 'Bs/h', e.costo_cajero_hora, 'min="0" step="any"', 'Costo por cada caja abierta durante una hora.')}
        ${campoColas('costo_espera_cliente_hora', 'Costo de espera del cliente C<sub>w</sub>', 'Bs/h', e.costo_espera_cliente_hora, 'min="0" step="any"', 'Valor asignado a una hora de espera de cada cliente.')}
      </form>
    </div>

    <div id="colasResultados"></div>

    <div class="card seccion" id="cardSim"></div>`;

  const form = document.getElementById('formColas');
  form.addEventListener('input', () => {
    clearTimeout(colas.timer);
    colas.timer = setTimeout(() => { leerColas(); calcularColas(); }, 350);
  });
  form.addEventListener('submit', (ev) => ev.preventDefault());
  document.getElementById('btnPico').addEventListener('click', async () => {
    await usarHoraPico(true);
    document.querySelector('[name=lambda]').value = colas.entrada.lambda;
    document.getElementById('origenLambda').innerHTML = colas.origen;
    calcularColas();
  });
  document.getElementById('btnGuardarCfg').addEventListener('click', guardarConfigCaja);

  iniciarSimulacion(document.getElementById('cardSim'));
  await calcularColas();
};

function campoColas(name, etiqueta, unidad, valor, attrs, textoAyuda = '') {
  return `
    <label class="campo">
      <span>${etiqueta}</span>
      <div class="input-unidad"><input name="${name}" type="number" ${attrs} value="${esc(valor)}" /><em>${unidad}</em></div>
      <small class="error" data-error="${name}"></small>
      ${textoAyuda ? `<small class="ayuda">${textoAyuda}</small>` : ''}
    </label>`;
}

/* ============================================================
   Modo simple: «Atención en caja»
   El usuario elige la hora (o el día y la hora) y λ se calcula con las ventas.
   ============================================================ */

const DIAS_NOMBRE = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_PLURAL = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

async function colasSimple(q) {
  if (!colas.sel) colas.sel = { tipo: 'hora', hora: null, dia: new Date().getDay() };
  if (q.has('hora')) {
    colas.sel.tipo = 'hora';
    colas.sel.hora = Number(q.get('hora'));
    history.replaceState(null, '', '#/colas');
  }
  const e = colas.entrada;
  const sel = colas.sel;

  $contenido.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>¿Cuántas cajas abrir?</h2>
          <p class="sub">Elige un momento y el sistema calcula, con tus ventas de los últimos 30 días, cuántos clientes llegan y cuánto esperarían.</p>
        </div>
      </div>
      <div class="selector-momento">
        <div class="campo">
          <span>Revisar por</span>
          <div class="segmentado" role="group" aria-label="Revisar por">
            <button type="button" data-tipo="hora" aria-pressed="${sel.tipo === 'hora'}">${ico('clock')} Hora del día</button>
            <button type="button" data-tipo="diahora" aria-pressed="${sel.tipo === 'diahora'}">${ico('calendar-days')} Día y hora</button>
          </div>
        </div>
        <label class="campo" id="campoDia" ${sel.tipo === 'diahora' ? '' : 'hidden'}>
          <span>Día</span>
          <select id="selDia" class="select">
            ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}" ${d === sel.dia ? 'selected' : ''}>${mayuscula(DIAS_NOMBRE[d])}</option>`).join('')}
          </select>
        </label>
        <label class="campo">
          <span>Hora</span>
          <select id="selHora" class="select"></select>
        </label>
        <div class="campo">
          <span>Cajas abiertas ${ayuda('cajasAbiertas')}</span>
          <div class="stepper">
            <button type="button" class="btn" data-cajas="-1" aria-label="Una caja menos">−</button>
            <input id="numCajas" type="number" min="1" max="20" step="1" value="${esc(e.num_cajas)}" inputmode="numeric" aria-label="Cajas abiertas" />
            <button type="button" class="btn" data-cajas="1" aria-label="Una caja más">+</button>
          </div>
          <small class="error" data-error="num_cajas"></small>
        </div>
      </div>
      <p class="frase-llegadas" id="fraseLlegadas"></p>

      <details class="ajustes" id="ajustes">
        <summary>${ico('sliders-horizontal')} Ajustes: tiempo de atención y costos</summary>
        <form class="form-grid form-grid-4" id="formAjustes" novalidate>
          ${campoColas('tiempo_atencion_min', `Minutos para atender a un cliente ${ayuda('tiempoAtencion')}`, 'min', e.tiempo_atencion_min, 'min="0" step="any"')}
          ${campoColas('costo_cajero_hora', `Sueldo del cajero por hora ${ayuda('sueldoCajero')}`, 'Bs/h', e.costo_cajero_hora, 'min="0" step="any"')}
          ${campoColas('costo_espera_cliente_hora', `Costo de hacer esperar a un cliente ${ayuda('costoEspera')}`, 'Bs/h', e.costo_espera_cliente_hora, 'min="0" step="any"')}
          ${campoColas('capacidad_maxima', `Capacidad máxima ${ayuda('capacidad')}`, 'personas', e.capacidad_maxima, 'min="1" step="1" placeholder="Sin límite"')}
        </form>
        <div class="acciones-fila"><button class="btn btn-primario" id="btnGuardarCfg">${ico('save')} Guardar ajustes</button></div>
      </details>
    </div>

    <div id="colasResultados"><div class="cargando"><span class="spinner"></span> Calculando…</div></div>

    <div class="card seccion" id="cardSim"></div>`;

  // Tipo de selección
  $contenido.querySelectorAll('[data-tipo]').forEach((b) => b.addEventListener('click', async () => {
    if (sel.tipo === b.dataset.tipo) return;
    sel.tipo = b.dataset.tipo;
    $contenido.querySelectorAll('[data-tipo]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    document.getElementById('campoDia').hidden = sel.tipo !== 'diahora';
    await cargarLlegadasSimple();
  }));
  document.getElementById('selDia').addEventListener('change', async (ev) => {
    sel.dia = Number(ev.target.value);
    await cargarLlegadasSimple();
  });
  document.getElementById('selHora').addEventListener('change', (ev) => {
    sel.hora = Number(ev.target.value);
    aplicarSeleccionSimple();
    calcularColasSimple();
  });

  // Cajas abiertas
  const $cajas = document.getElementById('numCajas');
  const cambiarCajas = (n) => {
    const v = Math.max(1, Math.min(20, n));
    $cajas.value = v;
    colas.entrada.num_cajas = v;
    calcularColasSimple();
  };
  $contenido.querySelectorAll('[data-cajas]').forEach((b) => b.addEventListener('click', () =>
    cambiarCajas((parseInt($cajas.value, 10) || 1) + Number(b.dataset.cajas))));
  $cajas.addEventListener('change', () => cambiarCajas(parseInt($cajas.value, 10) || 1));

  // Ajustes
  const form = document.getElementById('formAjustes');
  form.addEventListener('submit', (ev) => ev.preventDefault());
  form.addEventListener('input', () => {
    clearTimeout(colas.timer);
    colas.timer = setTimeout(() => { leerAjustesSimple(); calcularColasSimple(); }, 350);
  });
  document.getElementById('btnGuardarCfg').addEventListener('click', async () => {
    leerAjustesSimple();
    limpiarErroresForm(form);
    try {
      await api('/config-caja', { method: 'PUT', body: colas.entrada });
      toast('Ajustes de caja guardados');
    } catch (err) {
      mostrarErroresAjustes(err);
      toast(err.message, 'error');
    }
  });

  iniciarSimulacion(document.getElementById('cardSim'));
  await cargarLlegadasSimple();
}

function leerAjustesSimple() {
  const f = document.getElementById('formAjustes');
  if (!f) return;
  Object.assign(colas.entrada, Object.fromEntries(new FormData(f)));
}

function mostrarErroresAjustes(err) {
  const f = document.getElementById('formAjustes');
  const simples = {
    capacidad_maxima: 'Debe ser un número entero mayor o igual a las cajas abiertas, o quedar vacío.',
    num_cajas: 'Elige entre 1 y 20 cajas.',
  };
  Object.keys(err.errores || {}).forEach((k) => {
    const msg = simples[k] || err.errores[k];
    if (k === 'num_cajas') mostrarErrorCampo($contenido, k, msg);
    else mostrarErrorCampo(f, k, msg);
  });
  if (err.errores?.capacidad_maxima || err.errores?.tiempo_atencion_min) document.getElementById('ajustes').open = true;
}

/** Trae las llegadas por hora (de todos los días o de un día de la semana) y llena el selector de hora. */
async function cargarLlegadasSimple() {
  const sel = colas.sel;
  const cont = document.getElementById('colasResultados');
  try {
    colas.llegadas = await api(`/ventas/llegadas?dias=30${sel.tipo === 'diahora' ? `&dia=${sel.dia}` : ''}`);
  } catch (err) {
    cont.innerHTML = aviso(esc(err.message), 'peligro');
    return;
  }
  const r = colas.llegadas;
  if (!r.porHora.some((x) => x.hora === sel.hora)) sel.hora = r.pico?.hora ?? r.porHora[0]?.hora ?? null;
  const $hora = document.getElementById('selHora');
  if (!$hora) return;
  $hora.innerHTML = r.porHora.map((x) => `<option value="${x.hora}" ${x.hora === sel.hora ? 'selected' : ''}>
    ${franja(x.hora)}${r.pico && x.hora === r.pico.hora ? ' · la de más clientes' : ''}</option>`).join('');
  aplicarSeleccionSimple();
  await calcularColasSimple();
}

/** Toma λ de la franja elegida y arma la frase de llegadas. */
function aplicarSeleccionSimple() {
  const { sel, llegadas: r } = colas;
  const x = r?.porHora.find((h) => h.hora === sel.hora);
  const $frase = document.getElementById('fraseLlegadas');
  if (!x || !r.total_clientes) {
    colas.entrada.lambda = 0;
    if ($frase) $frase.innerHTML = '';
    return;
  }
  const conDia = sel.tipo === 'diahora';
  colas.entrada.lambda = Number(x.lambda.toFixed(4));
  colas.origen = conDia
    ? `Los ${DIAS_PLURAL[sel.dia]}, franja ${franja(x.hora)}: ${x.clientes} clientes en ${r.dias_observados} ${DIAS_PLURAL[sel.dia]} de los últimos ${r.dias} días.`
    : `Franja ${franja(x.hora)}: ${x.clientes} clientes en los últimos ${r.dias} días.`;
  const cuando = conDia ? `Los ${DIAS_PLURAL[sel.dia]} de ${franja(x.hora)}` : `De ${franja(x.hora)}`;
  const base = conDia
    ? `${x.clientes} cliente${x.clientes === 1 ? '' : 's'} en los últimos ${r.dias_observados} ${DIAS_PLURAL[sel.dia]}`
    : `${x.clientes} cliente${x.clientes === 1 ? '' : 's'} en los últimos ${r.dias} días`;
  if ($frase) {
    $frase.innerHTML = x.clientes
      ? `${ico('users')} <span>${cuando} <strong>${fraseLlegadas(x.lambda)}</strong> ${ayuda('llegadas')} <small>(${base}).</small></span>`
      : `${ico('users')} <span>${cuando} no llegaron clientes (${base}).</span>`;
  }
}

async function calcularColasSimple() {
  const cont = document.getElementById('colasResultados');
  if (!cont) return;
  const r0 = colas.llegadas;
  if (!r0) return;
  if (!r0.total_clientes) {
    cont.innerHTML = `<div class="card seccion">${estadoVacio({ icono: 'clock', titulo: 'Todavía no hay ventas en ese período',
      texto: 'Registra ventas en «Caja / Ventas»: cada venta cuenta como un cliente y con eso se calcula cuántas cajas abrir.' })}</div>`;
    return;
  }
  if (!(Number(colas.entrada.lambda) > 0)) {
    cont.innerHTML = `<div class="card seccion">${estadoVacio({ icono: 'coffee', ok: true, titulo: 'A esa hora no llegan clientes',
      texto: 'En los últimos 30 días no hubo ventas en esa franja. Elige otra hora.' })}</div>`;
    return;
  }

  limpiarErroresForm(document.getElementById('formAjustes'));
  limpiarErroresForm($contenido.querySelector('.selector-momento'));
  let r;
  try {
    r = await api('/colas/analizar', { method: 'POST', body: colas.entrada });
  } catch (err) {
    mostrarErroresAjustes(err);
    cont.innerHTML = `<div class="seccion">${aviso(esc(err.message), 'peligro')}</div>`;
    return;
  }
  colas.resultado = r;
  actualizarParamsSim(r.entrada);
  limpiarGraficos();

  const { entrada: e, analisis: a, optimizacion: o } = r;
  const opt = o.filas.find((f) => f.s === o.s_optimo);
  const F = a.estable ? formulasColas(e, a) : null;
  const h = (x) => `${fmtBsSimple(x)} <small>/hora</small>`;

  cont.innerHTML = `
    ${a.estable ? '' : `
    <div class="aviso aviso-peligro aviso-grande seccion">${ico('alert-triangle')}
      <div><strong>Con ${cajasAbiertas(e.s)} no alcanzas a atender a todos.</strong>
        Llegan unos ${fmtClientesHora(e.lambda)} clientes por hora y ${e.s === 1 ? 'una caja solo puede' : `${e.s} cajas solo pueden`} atender
        unos ${fmtEntero(e.s * e.mu)} por hora: la fila crecería sin parar.${opt ? ` Abre al menos ${cajasN(o.filas.find((f) => f.valido).s)}.` : ''}
        ${verCalculo(formulaVisible(e.s === 1 ? L`\rho = \dfrac{\lambda}{\mu} = \dfrac{${tex(e.lambda, 3)}}{${tex(e.mu, 2)}} = ${tex(a.rho, 3)} \geq 1`
          : L`\rho = \dfrac{\lambda}{s\mu} = \dfrac{${tex(e.lambda, 3)}}{${e.s} \times ${tex(e.mu, 2)}} = ${tex(a.rho, 3)} \geq 1`, null,
          'Si la ocupación ρ es 1 o más, llegan más clientes de los que se pueden atender.'))}
      </div>
    </div>`}

    <div class="grid grid-grandes seccion">
      ${tarjetaSimple('Tiempo de espera promedio', 'espera', a.estable ? fmtDuracion(a.Wq) : '—',
        a.estable ? `En la fila, antes de llegar a la caja. Con el cobro, en total: ${fmtDuracion(a.W)}.` : 'La fila no deja de crecer.',
        F ? formulaVisible(...F.Wqf) + formulaVisible(...F.Wf) : '', true)}
      ${tarjetaSimple('Personas en fila en promedio', 'fila', a.estable ? fmtPersonas(a.Lq) : '—',
        a.estable ? `Contando a quienes están pagando: ${fmtPersonas(a.L)}.` : '',
        F ? formulaVisible(...F.Lqf) + formulaVisible(...F.Lf) : '')}
      ${tarjetaSimple('Cajas recomendadas', 'cajasRec', opt ? String(opt.s) : '—',
        !opt ? `Ni con ${o.s_max} cajas se alcanza.` : opt.s === e.s ? 'Es lo que tienes abierto ahora.' : `Ahora tienes ${cajasAbiertas(e.s)}.`,
        formulaVisible(L`CT(s) = s\,C_s + L(s)\,C_w`, L`C_s = ${tex(e.cs)}\ \tfrac{\text{Bs}}{\text{h}},\quad C_w = ${tex(e.cw)}\ \tfrac{\text{Bs}}{\text{h}}`,
          `Se prueba de 1 a ${o.s_max} cajas y se elige la de menor costo total por hora (sueldos + espera).`))}
      ${tarjetaSimple('Costo por hora', 'costoHora', a.estable ? h(a.costo.total) : '—',
        a.estable ? `Sueldos ${fmtBsSimple(a.costo.cajeros)} + clientes esperando ${fmtBsSimple(a.costo.espera)}.` : '',
        a.estable ? formulaVisible(L`CT = s\,C_s + L\,C_w`, L`CT = ${e.s}(${tex(e.cs)}) + ${tex(a.L, 3)}(${tex(e.cw)}) = ${tex(a.costo.total)}`) : '')}
    </div>

    <div class="conclusion conclusion-grande">${ico('lightbulb')} ${fraseCajasSimple(e, a, o)}</div>

    <div class="card seccion" id="cardComparar">
      <div class="card-header">
        <div>
          <h2>Comparar según cajas abiertas</h2>
          <p class="sub">Con los mismos clientes por hora; solo cambia cuántas cajas abres.</p>
        </div>
      </div>
      <div class="grid grid-comparar">
        <div class="tabla-wrap">
          <table class="tabla-simple">
            <thead><tr><th>Cajas abiertas</th><th class="num">Espera promedio</th><th class="num">Personas en fila</th><th class="num">Costo por hora</th></tr></thead>
            <tbody>
              ${o.filas.map((f) => `
                <tr class="${f.s === o.s_optimo ? 'fila-optima' : ''} ${f.valido ? '' : 'fila-invalida'}">
                  <td><strong>${f.s}</strong> ${f.s === o.s_optimo ? '<span class="badge badge-ok">Recomendado</span>' : ''} ${f.s === e.s ? '<span class="badge">Ahora</span>' : ''}</td>
                  ${f.valido ? `
                  <td class="num">${fmtDuracion(f.Wq)}</td>
                  <td class="num">${fmtPersonas(f.Lq)}</td>
                  <td class="num"><strong>${fmtBsSimple(f.costo.total)}</strong></td>` : `
                  <td colspan="3" class="texto-peligro">${f.motivo === 'K < s' ? 'Más cajas que la capacidad máxima' : 'No alcanza: la fila crece sin parar'}</td>`}
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div class="chart-box"><canvas id="gCostos"></canvas></div>
      </div>
    </div>`;

  renderTex(cont);
  graficoCostos(e, o);
}

/** Frase de conclusión: «Con 2 cajas abiertas el cliente espera … Con 1 caja también alcanza y ahorras Bs 15/hora». */
function fraseCajasSimple(e, a, o) {
  const opt = o.filas.find((f) => f.s === o.s_optimo);
  const act = o.filas.find((f) => f.s === e.s);
  if (!opt) return `Ni con ${o.s_max} cajas se alcanza a atender a todos a esa hora. Revisa el tiempo de atención en «Ajustes».`;
  let t;
  if (!a.estable || !act?.valido) {
    t = `Con ${cajasAbiertas(e.s)} la fila crecería sin parar. Abre ${cajasN(opt.s)}: así el cliente espera ${fraseEspera(opt.Wq)} en promedio y el costo es de ${fmtBsSimple(opt.costo.total)}/hora.`;
  } else {
    t = `Con ${cajasAbiertas(e.s)} el cliente espera ${fraseEspera(a.Wq)} en promedio.`;
    const ahorro = act.costo.total - opt.costo.total;
    if (opt.s < e.s) {
      t += ` Con ${cajasN(opt.s)} también alcanza (espera ${fraseEspera(opt.Wq)}) y ahorras ${fmtBsSimple(ahorro)}/hora.`;
    } else if (opt.s > e.s) {
      t += ` Si abres ${cajasN(opt.s)}, la espera baja a ${fraseEspera(opt.Wq)} y ahorras ${fmtBsSimple(ahorro)}/hora, contando lo que cuesta hacer esperar a los clientes.`;
    } else {
      const menos = o.filas.find((f) => f.s === e.s - 1);
      t += menos?.valido
        ? ` Es la mejor opción: con ${cajasN(menos.s)} la espera subiría a ${fraseEspera(menos.Wq)}.`
        : ' Es la mejor opción para esa hora.';
    }
  }
  if (e.K !== null && a.estable && a.perdidos_hora >= 0.05) {
    t += ` Ojo: unos ${a.perdidos_hora < 1 ? 'pocos' : fmtEntero(a.perdidos_hora)} clientes por hora se van sin comprar porque la fila está llena.`;
  }
  return t;
}

async function usarHoraPico(avisar) {
  try {
    const r = await api('/ventas/llegadas?dias=30');
    if (r.pico) {
      colas.entrada.lambda = Number(r.pico.lambda.toFixed(4));
      colas.origen = `Hora pico de los últimos 30 días: franja ${franja(r.pico.hora)} (${r.pico.clientes} clientes en 30 días).`;
      return;
    }
  } catch { /* sin datos */ }
  colas.entrada.lambda = 20;
  colas.origen = 'No hay ventas registradas: se usa un λ de ejemplo. Puedes escribir cualquier valor.';
  if (avisar) toast('No hay ventas para calcular la hora pico', 'error');
}

function leerColas() {
  const f = document.getElementById('formColas');
  if (!f) return;
  const datos = Object.fromEntries(new FormData(f));
  if (datos.lambda !== String(colas.entrada.lambda)) colas.origen = 'λ ingresado manualmente.';
  colas.entrada = datos;
  document.getElementById('origenLambda').innerHTML = colas.origen;
}

async function guardarConfigCaja() {
  leerColas();
  limpiarErroresForm(document.getElementById('formColas'));
  try {
    await api('/config-caja', { method: 'PUT', body: colas.entrada });
    toast('Configuración de caja guardada');
  } catch (err) {
    Object.entries(err.errores || {}).forEach(([k, m]) => mostrarErrorCampo(document.getElementById('formColas'), k, m));
    toast(err.message, 'error');
  }
}

/* ============================================================
   Cálculo y resultados
   ============================================================ */

async function calcularColas() {
  const cont = document.getElementById('colasResultados');
  const form = document.getElementById('formColas');
  if (!cont) return;
  limpiarErroresForm(form);

  const t = Number(colas.entrada.tiempo_atencion_min);
  document.getElementById('notaMu').innerHTML = t > 0 ? `μ = 60 / ${fmt(t, 2)} = <strong>${fmt(60 / t, 2)} clientes/h por caja</strong>` : '';

  let r;
  try {
    r = await api('/colas/analizar', { method: 'POST', body: colas.entrada });
  } catch (err) {
    Object.entries(err.errores || {}).forEach(([k, m]) => mostrarErrorCampo(form, k, m));
    cont.innerHTML = `<div class="aviso aviso-peligro seccion">${ico('alert-triangle')} <div>${esc(err.message)}</div></div>`;
    return;
  }
  colas.resultado = r;
  actualizarParamsSim(r.entrada);

  // Destruir solo los gráficos de esta sección (la simulación usa canvas propio)
  limpiarGraficos();
  const { entrada: e, analisis: a, optimizacion: o } = r;

  cont.innerHTML = `
    <div class="colas-actualizacion" role="status">Resultados actualizados con los parámetros ingresados</div>
    <div class="card seccion modelo-card">
      <div class="modelo-badge">${a.modelo}</div>
      <div>
        <div class="kpi-label">Modelo detectado automáticamente</div>
        <p>${DESCRIPCION_MODELO[a.modelo]}</p>
        <p class="formula-nota">${EXPLICACION_MODELO[a.modelo]}</p>
        <p class="formula-nota">Notación de Kendall A/B/s/K: llegadas Markovianas / servicio Markoviano / ${e.s} caja${e.s > 1 ? 's' : ''}${e.K !== null ? ` / capacidad K = ${e.K}` : ' / capacidad infinita'}.</p>
      </div>
    </div>

    ${tarjetaConclusionColas(e, o)}

    ${a.estable ? '' : `
    <div class="aviso aviso-peligro aviso-grande seccion">${ico('alert-triangle')}
      <div><strong>El sistema es inestable, la fila crece sin límite.</strong>
        ρ = ${fmt(a.rho, 3)} ≥ 1: llegan ${fmt(e.lambda, 2)} clientes/h y ${e.s} caja${e.s > 1 ? 's' : ''} solo
        pueden atender ${fmt(e.s * e.mu, 2)} clientes/h. Agrega cajas, reduce el tiempo de atención o limita la capacidad K.
        ${formula(e.s === 1 ? L`\rho = \dfrac{\lambda}{\mu} = \dfrac{${tex(e.lambda, 3)}}{${tex(e.mu, 2)}} = ${tex(a.rho, 3)} \geq 1`
          : L`\rho = \dfrac{\lambda}{s\mu} = \dfrac{${tex(e.lambda, 3)}}{${e.s} \times ${tex(e.mu, 2)}} = ${tex(a.rho, 3)} \geq 1`)}
      </div>
    </div>`}

    ${a.estable ? `
    <div class="grid grid-resultados">${tarjetasColas(e, a)}</div>

    <div class="grid grid-2">
      <div class="card">
        <h2>Distribución de probabilidad P<sub>n</sub></h2>
        <p class="sub">Probabilidad de que haya n clientes en el sistema (en fila + en atención).</p>
        <div class="chart-box chart-alto"><canvas id="gPn"></canvas></div>
        <div class="leyenda-pn">
          <span><i style="background:${COLOR.acento}"></i>Sin fila (n ≤ s)</span>
          <span><i style="background:${COLOR.primario}"></i>Con fila (n &gt; s)</span>
          ${e.K !== null ? `<span><i style="background:${COLOR.peligro}"></i>Sistema lleno (n = K)</span>` : ''}
        </div>
        ${formulaPn(e, a)}
        <p class="formula-nota">Cada barra muestra la posibilidad de tener esa cantidad de clientes dentro del local. Las barras verdes son clientes en atención; las azules indican que hay fila${e.K !== null ? '; la roja señala que el sistema está lleno.' : '.'}</p>
      </div>
      <div class="card">
        <h2>Tabla de P<sub>n</sub></h2>
        <p class="sub">${a.distribucion.resto > 0
          ? `Se muestran los valores hasta acumular el ${fmt((1 - a.distribucion.resto) * 100, 1)} %; P(n &gt; ${a.distribucion.lista.at(-1).n}) = ${fmt(a.distribucion.resto, 4)}.`
          : `n = 0 … ${e.K}. La suma de todas las P<sub>n</sub> es 1.`}</p>
        <p class="formula-nota">n es el número de clientes en el local; P<sub>n</sub> es la probabilidad de observar exactamente n. “Acumulada” suma las probabilidades hasta esa fila.</p>
        <div class="tabla-wrap tabla-scroll">
          <table>
            <thead><tr><th class="num">n</th><th class="num">P<sub>n</sub></th><th class="num">Acumulada</th><th>Situación</th></tr></thead>
            <tbody>${filasPn(e, a)}</tbody>
          </table>
        </div>
      </div>
    </div>` : ''}

    ${tarjetaOptimizacion(e, o)}`;

  cont.classList.remove('colas-calculo-actualizado');
  void cont.offsetWidth;
  cont.classList.add('colas-calculo-actualizado');
  renderTex(cont);
  if (a.estable) graficoPn(e, a);
  graficoCostos(e, o);
}

function tarjetasColas(e, a) {
  const { lambda: l, mu, s, K } = e;
  const m = a.modelo;
  const tl = tex(l, 3);
  const tm = tex(mu, 2);
  const conK = K !== null;
  const unaCaja = s === 1;
  const tarjetas = [];
  const { P0f, Lqf, Lf, Wqf, Wf } = formulasColas(e, a);

  // ρ
  tarjetas.push(resultado(conK ? 'Intensidad de tráfico' : 'Factor de utilización', L`\rho`, `${fmt(a.rho * 100, 2)} %`,
    formula(unaCaja ? L`\rho = \dfrac{\lambda}{\mu}` : L`\rho = \dfrac{\lambda}{s\,\mu}`,
      unaCaja ? L`\rho = \dfrac{${tl}}{${tm}} = ${tex(a.rho, 4)}` : L`\rho = \dfrac{${tl}}{${s} \times ${tm}} = ${tex(a.rho, 4)}`,
      conK ? `Con capacidad limitada ρ puede ser ≥ 1. Utilización real de las cajas: <strong>${fmt(a.utilizacion * 100, 2)} %</strong> (λ̄ / sμ).`
      : 'Indica qué tan ocupadas están las cajas: cerca de 100 % queda poca capacidad libre para absorber aumentos de llegadas.')));

  tarjetas.push(resultado('Probabilidad de sistema vacío', L`P_0`, `${fmt(a.P0 * 100, 2)} %`,
    formula(P0f[0], P0f[1], 'Probabilidad de que no haya ningún cliente esperando ni siendo atendido.')));

  tarjetas.push(resultado('Clientes en la fila', L`L_q`, `${fmt(a.Lq, 3)} clientes`, formula(...Lqf)));

  tarjetas.push(resultado('Clientes en el sistema', L`L`, `${fmt(a.L, 3)} clientes`, formula(...Lf)));

  tarjetas.push(resultado('Tiempo de espera en la fila', L`W_q`, fmtTiempo(a.Wq), formula(...Wqf), true));

  tarjetas.push(resultado('Tiempo total en el sistema', L`W`, fmtTiempo(a.W), formula(...Wf)));

  // Extras
  if (conK) {
    tarjetas.push(resultado('Tasa efectiva de llegadas', L`\bar\lambda`, `${fmt(a.lambda_efectiva, 3)} clientes/h`,
      formula(L`\bar\lambda = \lambda\,(1 - P_K)`, L`\bar\lambda = ${tl}\,(1 - ${tex(a.PK, 4)}) = ${tex(a.lambda_efectiva, 3)}`,
        `Es la cantidad de clientes que sí logra entrar por hora. Se pierden <strong>${fmt(a.perdidos_hora, 3)} clientes/h</strong> porque encuentran el sistema lleno.`)));
    tarjetas.push(resultado('Probabilidad de sistema lleno', L`P_K`, `${fmt(a.PK * 100, 2)} %`,
      formula(L`P_K = P_{${K}}`, null, 'Probabilidad de que el sistema esté lleno. Si llega alguien en ese momento, no puede ingresar.')));
  } else if (!unaCaja) {
    tarjetas.push(resultado('Probabilidad de tener que esperar', L`P_w`, `${fmt(a.prob_esperar * 100, 2)} %`,
      formula(L`P_w = \dfrac{P_0\,(\lambda/\mu)^s}{s!\,(1-\rho)}`, L`P_w = ${tex(a.prob_esperar, 4)}`, 'Probabilidad de que un cliente encuentre todas las cajas ocupadas y tenga que esperar.')));
  }

  tarjetas.push(resultado('Costo total por hora', L`CT`, `${fmtBs(a.costo.total)} /h`,
    formula(L`CT = s\,C_s + L\,C_w`,
      L`CT = ${s}(${tex(e.cs)}) + ${tex(a.L, 3)}(${tex(e.cw)}) = ${tex(a.costo.total)}`,
      'Suma el costo de tener cajas abiertas y el costo estimado de los clientes que esperan o reciben atención.')));

  return tarjetas.join('');
}

/** Fórmulas general + sustituida de P0, Lq, L, Wq y W según el modelo (las usan ambos modos). */
function formulasColas(e, a) {
  const { lambda: l, mu, K } = e;
  const m = a.modelo;
  const tl = tex(l, 3);
  const tm = tex(mu, 2);
  const s = e.s;
  // P0
  const P0f = {
    'M/M/1': [L`P_0 = 1 - \rho`, L`P_0 = 1 - ${tex(a.rho, 4)} = ${tex(a.P0, 4)}`],
    'M/M/s': [L`P_0 = \left[\sum_{n=0}^{s-1}\dfrac{(\lambda/\mu)^n}{n!} + \dfrac{(\lambda/\mu)^s}{s!\,(1-\rho)}\right]^{-1}`,
      L`P_0 = \left[${tex(a.suma_P0, 4)} + \dfrac{${tex(a.termino_s, 4)}}{1-${tex(a.rho, 4)}}\right]^{-1} = ${tex(a.P0, 4)}`],
    'M/M/1/K': Math.abs(a.rho - 1) < 1e-9
      ? [L`P_0 = \dfrac{1}{K+1}\quad(\rho = 1)`, L`P_0 = \dfrac{1}{${K}+1} = ${tex(a.P0, 4)}`]
      : [L`P_0 = \dfrac{1-\rho}{1-\rho^{K+1}}`, L`P_0 = \dfrac{1-${tex(a.rho, 4)}}{1-${tex(a.rho, 4)}^{${K + 1}}} = ${tex(a.P0, 4)}`],
    'M/M/s/K': [L`P_0 = \left[\sum_{n=0}^{s}\dfrac{(\lambda/\mu)^n}{n!} + \sum_{n=s+1}^{K}\dfrac{(\lambda/\mu)^n}{s!\,s^{\,n-s}}\right]^{-1}`,
      L`P_0 = ${tex(a.P0, 4)}`],
  }[m];
  // Lq
  const Lqf = {
    'M/M/1': [L`L_q = \dfrac{\lambda^2}{\mu(\mu-\lambda)}`, L`L_q = \dfrac{${tl}^2}{${tm}(${tm}-${tl})} = ${tex(a.Lq, 4)}`],
    'M/M/s': [L`L_q = \dfrac{P_0\,(\lambda/\mu)^s\,\rho}{s!\,(1-\rho)^2}`,
      L`L_q = \dfrac{${tex(a.P0, 4)} \times ${tex(a.termino_s * fact(s), 4)} \times ${tex(a.rho, 4)}}{${s}!\,(1-${tex(a.rho, 4)})^2} = ${tex(a.Lq, 4)}`],
    'M/M/1/K': [L`L_q = L - (1 - P_0)`, L`L_q = ${tex(a.L, 4)} - (1 - ${tex(a.P0, 4)}) = ${tex(a.Lq, 4)}`],
    'M/M/s/K': [L`L_q = \sum_{n=s+1}^{K}(n-s)\,P_n`, L`L_q = ${tex(a.Lq, 4)}`],
  }[m];
  // L
  const Lf = {
    'M/M/1': [L`L = \dfrac{\lambda}{\mu-\lambda}`, L`L = \dfrac{${tl}}{${tm}-${tl}} = ${tex(a.L, 4)}`],
    'M/M/s': [L`L = L_q + \dfrac{\lambda}{\mu}`, L`L = ${tex(a.Lq, 4)} + \dfrac{${tl}}{${tm}} = ${tex(a.L, 4)}`],
    'M/M/1/K': Math.abs(a.rho - 1) < 1e-9
      ? [L`L = \dfrac{K}{2}\quad(\rho=1)`, L`L = \dfrac{${K}}{2} = ${tex(a.L, 4)}`]
      : [L`L = \dfrac{\rho}{1-\rho} - \dfrac{(K+1)\,\rho^{K+1}}{1-\rho^{K+1}}`, L`L = ${tex(a.L, 4)}`],
    'M/M/s/K': [L`L = \sum_{n=0}^{K} n\,P_n`, L`L = ${tex(a.L, 4)}`],
  }[m];
  // Wq y W
  const h = (x) => L`${tex(x, 5)}\ \text{h} = ${tex(x * 60, 2)}\ \text{min}`;
  const Wqf = {
    'M/M/1': [L`W_q = \dfrac{\lambda}{\mu(\mu-\lambda)}`, L`W_q = \dfrac{${tl}}{${tm}(${tm}-${tl})} = ${h(a.Wq)}`],
    'M/M/s': [L`W_q = \dfrac{L_q}{\lambda}`, L`W_q = \dfrac{${tex(a.Lq, 4)}}{${tl}} = ${h(a.Wq)}`],
  }[m] || [L`W_q = \dfrac{L_q}{\bar\lambda}`, L`W_q = \dfrac{${tex(a.Lq, 4)}}{${tex(a.lambda_efectiva, 3)}} = ${h(a.Wq)}`];
  const Wf = {
    'M/M/1': [L`W = \dfrac{1}{\mu-\lambda}`, L`W = \dfrac{1}{${tm}-${tl}} = ${h(a.W)}`],
    'M/M/s': [L`W = W_q + \dfrac{1}{\mu}`, L`W = ${tex(a.Wq, 5)} + \dfrac{1}{${tm}} = ${h(a.W)}`],
  }[m] || [L`W = \dfrac{L}{\bar\lambda}`, L`W = \dfrac{${tex(a.L, 4)}}{${tex(a.lambda_efectiva, 3)}} = ${h(a.W)}`];
  return { P0f, Lqf, Lf, Wqf, Wf };
}

function fact(n) { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; }

function formulaPn(e, a) {
  const m = a.modelo;
  const nota = 'Esta expresión calcula la probabilidad de encontrar exactamente n clientes en el sistema.';
  if (m === 'M/M/1') return formula(L`P_n = (1-\rho)\,\rho^n`, null, nota);
  if (m === 'M/M/1/K') return formula(L`P_n = P_0\,\rho^n,\quad n = 0,\dots,K`, null, nota);
  return formula(m === 'M/M/s'
    ? L`P_n = \begin{cases} \dfrac{(\lambda/\mu)^n}{n!}P_0 & n \le s \\[6pt] \dfrac{(\lambda/\mu)^n}{s!\,s^{\,n-s}}P_0 & n > s \end{cases}`
    : L`P_n = \begin{cases} \dfrac{(\lambda/\mu)^n}{n!}P_0 & n \le s \\[6pt] \dfrac{(\lambda/\mu)^n}{s!\,s^{\,n-s}}P_0 & s < n \le K \end{cases}`,
  null, nota);
}

function situacion(n, s, K) {
  let txt;
  if (n === 0) txt = 'Todas las cajas libres';
  else if (n <= s) txt = `${n} en atención${s - n ? `, ${s - n} caja${s - n > 1 ? 's' : ''} libre${s - n > 1 ? 's' : ''}` : ', sin fila'}`;
  else txt = `${s} en atención, ${n - s} en fila`;
  return K !== null && n === K ? `${txt} <span class="badge badge-peligro">lleno</span>` : txt;
}

function filasPn(e, a) {
  let acum = 0;
  return a.distribucion.lista.map(({ n, p }) => {
    acum += p;
    return `<tr><td class="num">${n}</td><td class="num">${fmt(p, 4)}</td><td class="num">${fmt(acum, 4)}</td><td>${situacion(n, e.s, e.K)}</td></tr>`;
  }).join('');
}

function graficoPn(e, a) {
  const lista = a.distribucion.lista;
  nuevoGrafico('gPn', {
    type: 'bar',
    data: {
      labels: lista.map((x) => x.n),
      datasets: [{
        label: 'Pn', data: lista.map((x) => x.p), borderRadius: 4,
        backgroundColor: lista.map((x) => (e.K !== null && x.n === e.K ? COLOR.peligro : x.n <= e.s ? COLOR.acento : COLOR.primario)),
      }],
    },
    options: {
      plugins: {
        tooltip: { callbacks: { title: (it) => `n = ${it[0].label}`, label: (it) => `Pn = ${fmt(it.parsed.y, 4)} (${fmt(it.parsed.y * 100, 2)} %)` } },
      },
      scales: {
        x: { grid: { display: false }, title: { display: true, text: 'n (clientes en el sistema)' } },
        y: { beginAtZero: true, grid: { color: COLOR.grid }, title: { display: true, text: 'Probabilidad' } },
      },
    },
  });
}

/* ---------- Optimización del número de cajas ---------- */

function tarjetaOptimizacion(e, o) {
  const conK = e.K !== null;

  return `
    <div class="card seccion" id="cardComparar">
      <h2>Optimización del número de cajas</h2>
      <p class="sub">Mismo λ = ${fmt(e.lambda, 3)} clientes/h, μ = ${fmt(e.mu, 2)} clientes/h${conK ? ` y K = ${e.K}` : ''}; se varía s de 1 a ${o.s_max}.</p>
      <p class="formula-nota">Compara cuántos clientes y cuánto tiempo de espera habría con distintas cantidades de cajas. “Óptimo” marca la opción con menor costo total por hora; “Actual” indica la configuración seleccionada.</p>
      <div class="tabla-wrap">
        <table>
          <thead><tr>
            <th class="num">s</th><th>Modelo</th><th class="num">ρ</th><th class="num">L<sub>q</sub></th><th class="num">L</th>
            <th class="num">W<sub>q</sub></th><th class="num">W</th>${conK ? '<th class="num">P<sub>K</sub></th>' : ''}
            <th class="num">s·C<sub>s</sub></th><th class="num">L·C<sub>w</sub></th><th class="num">Costo total/h</th>
          </tr></thead>
          <tbody>
            ${o.filas.map((f) => f.valido ? `
              <tr class="${f.s === o.s_optimo ? 'fila-optima' : ''}">
                <td class="num"><strong>${f.s}</strong></td>
                <td>${f.modelo} ${f.s === o.s_optimo ? '<span class="badge badge-ok">Óptimo</span>' : ''} ${f.s === e.s ? '<span class="badge">Actual</span>' : ''}</td>
                <td class="num">${fmt(f.rho, 3)}</td>
                <td class="num">${fmt(f.Lq, 3)}</td>
                <td class="num">${fmt(f.L, 3)}</td>
                <td class="num">${fmtTiempo(f.Wq)}</td>
                <td class="num">${fmtTiempo(f.W)}</td>
                ${conK ? `<td class="num">${fmt(f.PK * 100, 2)} %</td>` : ''}
                <td class="num">${fmtBs(f.costo.cajeros)}</td>
                <td class="num">${fmtBs(f.costo.espera)}</td>
                <td class="num"><strong>${fmtBs(f.costo.total)}</strong></td>
              </tr>` : `
              <tr class="fila-invalida">
                <td class="num"><strong>${f.s}</strong></td>
                <td>${f.modelo} ${f.s === e.s ? '<span class="badge">Actual</span>' : ''}</td>
                <td class="num">${f.rho !== undefined ? fmt(f.rho, 3) : '—'}</td>
                <td colspan="${conK ? 8 : 7}" class="texto-peligro">${f.motivo}${f.motivo.startsWith('Inestable') ? ': la fila crece sin límite' : ''}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="grid grid-2 grid-costos seccion">
        <div>
          <h3>Costo por cantidad de cajas</h3>
          <p class="formula-nota">Cada barra suma el costo del personal (naranja) y el costo estimado de espera (verde o azul). La barra más baja representa el menor costo total.</p>
          <div class="chart-box"><canvas id="gCostos"></canvas></div>
        </div>
        ${formula(L`CT(s) = s\,C_s + L(s)\,C_w`, L`C_s = ${tex(e.cs)}\ \tfrac{\text{Bs}}{\text{h}},\quad C_w = ${tex(e.cw)}\ \tfrac{\text{Bs}}{\text{h}}`,
          'Más cajas aumentan el costo de personal pero reducen el número de clientes en el sistema (L) y su costo de espera. El óptimo equilibra ambos.')}
      </div>
    </div>`;
}

function tarjetaConclusionColas(e, o) {
  const opt = o.filas.find((fila) => fila.s === o.s_optimo);
  if (!opt) {
    return `<section class="card tarjeta-conclusion urgente">
      ${ico('alert-triangle')}
      <div><h3>Conclusión</h3><p>No se encontró una configuración estable entre 1 y ${o.s_max} cajas.
        Revisa la tasa de llegadas o el tiempo de atención antes de decidir cuántas cajas operar.</p></div>
    </section>`;
  }

  const actual = o.filas.find((fila) => fila.s === e.s);
  const partes = [`Para la hora pico, opera con <strong>${opt.s} caja${opt.s > 1 ? 's' : ''}</strong>.
    La espera promedio en la fila será de <strong>${fmtTiempo(opt.Wq)}</strong> y el costo total estimado
    será de <strong>${fmtBs(opt.costo.total)}/h</strong> (cajas: ${fmtBs(opt.costo.cajeros)}/h; espera: ${fmtBs(opt.costo.espera)}/h).`];

  if (actual?.valido && actual.s !== opt.s) {
    partes.push(`Con las ${actual.s} cajas actuales, el costo es ${fmtBs(actual.costo.total)}/h,
      ${fmtBs(actual.costo.total - opt.costo.total)}/h más que la recomendación.`);
  } else if (actual && !actual.valido) {
    partes.push(`La configuración actual de ${actual.s} caja${actual.s > 1 ? 's' : ''} es inestable.`);
  } else if (actual?.s === opt.s) {
    partes.push('La configuración actual ya coincide con la recomendación.');
  }
  if (opt.s === o.s_max) {
    partes.push(`La recomendación está en el límite evaluado (${o.s_max} cajas); podría convenir analizar una capacidad mayor.`);
  }

  return `<section class="card tarjeta-conclusion">
    ${ico('lightbulb')}
    <div><h3>Conclusión para la hora pico</h3><p>${partes.join(' ')}</p></div>
  </section>`;
}

function graficoCostos(e, o) {
  const validas = o.filas.filter((f) => f.valido);
  if (!validas.length) return;
  nuevoGrafico('gCostos', {
    type: 'bar',
    data: {
      labels: validas.map((f) => `${f.s} caja${f.s > 1 ? 's' : ''}`),
      datasets: [
        { label: S('Sueldos de cajeros', 'Costo de cajeros s·Cs'), data: validas.map((f) => f.costo.cajeros), backgroundColor: COLOR.naranja, borderRadius: 4, stack: 'c' },
        {
          label: S('Costo de hacer esperar', 'Costo de espera L·Cw'), data: validas.map((f) => f.costo.espera), borderRadius: 4, stack: 'c',
          backgroundColor: validas.map((f) => (f.s === o.s_optimo ? COLOR.acento : COLOR.primario)),
        },
      ],
    },
    options: {
      plugins: {
        legend: { display: true, position: 'bottom', labels: { boxWidth: 10 } },
        tooltip: {
          callbacks: {
            label: (it) => `${it.dataset.label}: ${fmtBs(it.parsed.y)}`,
            footer: (it) => `Total: ${fmtBs(validas[it[0].dataIndex].costo.total)}/h`,
          },
        },
      },
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: { stacked: true, beginAtZero: true, grid: { color: COLOR.grid }, title: { display: true, text: 'Bs por hora' } },
      },
    },
  });
}

/* ============================================================
   Simulación animada
   ============================================================ */

const VELOCIDADES = [0.5, 1, 2, 5, 10, 30, 60];

const sim = {
  corriendo: false,
  vel: 1,                // minutos simulados por segundo real
  params: null,          // { lambda, tiempo, s, K }
  canvas: null, ctx: null, W: 0, H: 0,
};

function exponencial(media) { return -Math.log(1 - Math.random()) * media; }

function iniciarSimulacion(card) {
  card.innerHTML = `
    <div class="card-header">
      <div>
        <h2>Simulación animada</h2>
        <p class="sub">${S('Mira cómo se forma la fila: los clientes llegan al azar, hacen una sola fila y pasan a la primera caja libre.',
          'Clientes que llegan al azar (Poisson, tasa λ), hacen una sola fila y se atienden en s cajas con tiempos exponenciales (media 1/μ).')}</p>
      </div>
      <div class="acciones-fila sin-margen">
        <button class="btn btn-primario" id="simPlay">${ico('play')} Iniciar</button>
        <button class="btn" id="simReset">${ico('rotate-ccw')} Reiniciar</button>
        <label class="check">Velocidad:
          <select id="simVel" class="select">
            ${VELOCIDADES.map((v) => `<option value="${v}">1 s = ${fmt(v, v < 1 ? 1 : 0)} min</option>`).join('')}
          </select>
        </label>
      </div>
    </div>
    <div class="sim-stats" id="simStats"></div>
    <div class="sim-lienzo"><canvas id="simCanvas"></canvas></div>
    <div class="leyenda-pn">
      <span><i style="background:${COLOR.primario}"></i>En fila</span>
      <span><i style="background:${COLOR.acento}"></i>En atención</span>
      <span><i style="background:var(--sim-sale)"></i>Atendido (sale)</span>
      <span><i style="background:${COLOR.peligro}"></i>Rechazado (sistema lleno)</span>
    </div>
    <p class="formula-nota">${S('Mientras más tiempo corre la simulación, más se parecen sus promedios a los calculados arriba.',
      'La animación muestra clientes que llegan, esperan y pasan a una caja libre. Si hay límite K y el sistema está lleno, la nueva llegada se rechaza. Los promedios observados se acercan a los valores teóricos (L<sub>q</sub>, L, W<sub>q</sub>) a medida que avanza la simulación. La velocidad solo acelera o ralentiza la demostración.')}</p>`;

  sim.canvas = document.getElementById('simCanvas');
  sim.colores = {
    carril: cssVar('--sim-carril'), caja: cssVar('--sim-caja'), borde: cssVar('--sim-caja-borde'),
    ocupada: cssVar('--sim-ocupada'), sale: cssVar('--sim-sale'), texto: cssVar('--muted'),
    textoFuerte: cssVar('--text-2'), fondo: cssVar('--surface-2'),
  };
  sim.ctx = sim.canvas.getContext('2d');
  sim.corriendo = false;

  document.getElementById('simPlay').addEventListener('click', () => {
    sim.corriendo = !sim.corriendo;
    sim.ultimo = performance.now();
    actualizarBotonSim();
  });
  document.getElementById('simReset').addEventListener('click', () => reiniciarSim());
  document.getElementById('simVel').addEventListener('change', (ev) => { sim.vel = Number(ev.target.value); });

  const ajustar = () => {
    const ratio = window.devicePixelRatio || 1;
    sim.W = sim.canvas.clientWidth;
    sim.H = sim.canvas.clientHeight;
    sim.canvas.width = sim.W * ratio;
    sim.canvas.height = sim.H * ratio;
    sim.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  };
  new ResizeObserver(ajustar).observe(sim.canvas);
  ajustar();

  sim.ultimo = performance.now();
  requestAnimationFrame(bucleSim);
}

function actualizarBotonSim() {
  const b = document.getElementById('simPlay');
  if (b) b.innerHTML = sim.corriendo ? `${ico('pause')} Pausar` : `${ico('play')} Iniciar`;
}

/** Se llama cada vez que cambian los parámetros: reinicia con los nuevos valores. */
function actualizarParamsSim(e) {
  const nuevos = { lambda: e.lambda, tiempo: e.tiempo, s: e.s, K: e.K };
  if (sim.params && JSON.stringify(sim.params) === JSON.stringify(nuevos)) return;
  const primera = !sim.params;
  sim.params = nuevos;
  if (sim.canvas) sim.canvas.style.height = `${Math.max(240, Math.min(560, e.s * 52 + 40))}px`;
  if (primera) {
    // Velocidad sugerida: ~1,5 llegadas por segundo real
    const ideal = (1.5 * 60) / e.lambda;
    sim.vel = VELOCIDADES.reduce((m, v) => (Math.abs(Math.log(v / ideal)) < Math.abs(Math.log(m / ideal)) ? v : m));
    const sel = document.getElementById('simVel');
    if (sel) sel.value = sim.vel;
  }
  reiniciarSim();
}

function reiniciarSim() {
  const p = sim.params;
  if (!p) return;
  Object.assign(sim, {
    t: 0,
    proxLlegada: exponencial(60 / p.lambda),
    cajas: Array.from({ length: p.s }, () => ({ cliente: null, fin: Infinity })),
    fila: [],
    visibles: [],           // clientes dibujados
    st: { areaQ: 0, areaL: 0, llegadas: 0, atendidos: 0, rechazados: 0, inicios: 0, esperaTotal: 0, ocupacion: 0 },
    ultimoTexto: 0,
  });
  pintarStats();
}

function enSistema() { return sim.fila.length + sim.cajas.filter((c) => c.cliente).length; }

function posCaja(i) {
  const n = sim.params.s;
  const alto = Math.min(56, (sim.H - 30) / n);
  const total = alto * n;
  return { x: sim.W - 110, y: (sim.H - total) / 2 + alto * (i + 0.5), alto };
}

const ESPACIO = 24;
function posFila(i) { return { x: sim.W - 190 - i * ESPACIO, y: sim.H / 2 }; }
function maxVisiblesFila() { return Math.max(1, Math.floor((sim.W - 250) / ESPACIO)); }

function asignarCaja(cliente, i) {
  const c = sim.cajas[i];
  c.cliente = cliente;
  c.fin = sim.t + exponencial(sim.params.tiempo);
  cliente.estado = 'atencion';
  cliente.caja = i;
  sim.st.inicios++;
  sim.st.esperaTotal += sim.t - cliente.llegada;
}

function procesarEventos(tFin) {
  let guard = 0;
  while (guard++ < 5000) {
    let iCaja = -1;
    let tCaja = Infinity;
    sim.cajas.forEach((c, i) => { if (c.fin < tCaja) { tCaja = c.fin; iCaja = i; } });
    const tEvento = Math.min(sim.proxLlegada, tCaja);
    if (tEvento > tFin) break;

    acumular(tEvento - sim.t);
    sim.t = tEvento;

    if (sim.proxLlegada <= tCaja) {
      // Llegada
      sim.st.llegadas++;
      const cli = { id: sim.st.llegadas, llegada: sim.t, x: 10, y: sim.H / 2, alfa: 1, estado: 'fila' };
      if (sim.params.K !== null && enSistema() >= sim.params.K) {
        cli.estado = 'rechazado';
        sim.st.rechazados++;
      } else {
        const libre = sim.cajas.findIndex((c) => !c.cliente);
        if (libre >= 0) asignarCaja(cli, libre);
        else sim.fila.push(cli);
      }
      if (sim.visibles.length < 400) sim.visibles.push(cli);
      sim.proxLlegada = sim.t + exponencial(60 / sim.params.lambda);
    } else {
      // Fin de atención
      const c = sim.cajas[iCaja];
      c.cliente.estado = 'sale';
      c.cliente = null;
      c.fin = Infinity;
      sim.st.atendidos++;
      if (sim.fila.length) asignarCaja(sim.fila.shift(), iCaja);
    }
  }
  acumular(tFin - sim.t);
  sim.t = tFin;
}

function acumular(dt) {
  if (dt <= 0) return;
  sim.st.areaQ += sim.fila.length * dt;
  sim.st.areaL += enSistema() * dt;
  sim.st.ocupacion += sim.cajas.filter((c) => c.cliente).length * dt;
}

function bucleSim(ahora) {
  if (!sim.canvas?.isConnected) return; // se salió de la vista: se detiene el bucle
  const dtReal = Math.min(0.1, (ahora - sim.ultimo) / 1000);
  sim.ultimo = ahora;

  if (sim.params && sim.cajas) {
    if (sim.corriendo) procesarEventos(sim.t + dtReal * sim.vel);
    moverClientes(dtReal);
    dibujarSim();
    if (ahora - sim.ultimoTexto > 150) { pintarStats(); sim.ultimoTexto = ahora; }
  }
  requestAnimationFrame(bucleSim);
}

function moverClientes(dt) {
  const k = Math.min(1, dt * 7);
  const max = maxVisiblesFila();
  sim.fila.forEach((c, i) => { c.tx = posFila(Math.min(i, max)).x; c.ty = sim.H / 2; c.oculto = i >= max; });
  sim.visibles.forEach((c) => {
    if (c.estado === 'atencion') { const p = posCaja(c.caja); c.tx = p.x; c.ty = p.y; }
    else if (c.estado === 'sale') { c.tx = sim.W + 30; c.ty ??= c.y; if (sim.corriendo) c.alfa -= dt * 0.8; }
    else if (c.estado === 'rechazado') { c.tx = 60; c.ty = 14; if (sim.corriendo) c.alfa -= dt * 1.2; }
    c.x += (c.tx - c.x) * k;
    c.y += (c.ty - c.y) * k;
  });
  sim.visibles = sim.visibles.filter((c) => c.alfa > 0 && c.x < sim.W + 20);
}

function dibujarSim() {
  const { ctx, W, H } = sim;
  ctx.clearRect(0, 0, W, H);

  // Entrada y carril de la fila
  ctx.fillStyle = sim.colores.carril;
  ctx.fillRect(0, H / 2 - 16, W - 170, 32);
  ctx.fillStyle = sim.colores.texto;
  ctx.font = "600 11px 'Inter', sans-serif";
  ctx.textAlign = 'left';
  ctx.fillText('ENTRADA', 8, H / 2 - 22);
  ctx.textAlign = 'right';
  ctx.fillText('FILA ÚNICA', W - 176, H / 2 - 22);

  // Cajas
  sim.cajas.forEach((c, i) => {
    const p = posCaja(i);
    const h = Math.max(18, p.alto - 8);
    ctx.fillStyle = c.cliente ? sim.colores.ocupada : sim.colores.caja;
    ctx.strokeStyle = c.cliente ? COLOR.acento : sim.colores.borde;
    ctx.lineWidth = 1.5;
    redondeado(ctx, p.x - 28, p.y - h / 2, 104, h, 8);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = sim.colores.textoFuerte;
    ctx.textAlign = 'left';
    ctx.font = `600 ${h < 26 ? 10 : 12}px 'Inter', sans-serif`;
    ctx.fillText(`Caja ${i + 1}`, p.x + 16, p.y + 4);
  });

  // Clientes
  const r = Math.min(9, Math.max(5, (posCaja(0).alto - 14) / 2));
  sim.visibles.forEach((c) => {
    if (c.oculto) return;
    ctx.globalAlpha = Math.max(0, Math.min(1, c.alfa));
    ctx.fillStyle = { fila: COLOR.primario, atencion: COLOR.acento, sale: sim.colores.sale, rechazado: COLOR.peligro }[c.estado];
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = sim.colores.fondo;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  // Clientes de la fila que no caben en pantalla
  const ocultos = sim.fila.length - maxVisiblesFila();
  if (ocultos > 0) {
    ctx.fillStyle = COLOR.peligro;
    ctx.font = "700 13px 'Inter', sans-serif";
    ctx.textAlign = 'left';
    ctx.fillText(`+${ocultos} más en fila`, 8, H / 2 + 34);
  }
}

function redondeado(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function pintarStats() {
  const el = document.getElementById('simStats');
  if (!el || !sim.st) return;
  const st = sim.st;
  const teo = colas.resultado?.analisis;
  const t = sim.t;
  const hh = Math.floor(t / 60);
  const mm = Math.floor(t % 60);
  const prom = (x) => (t > 0 ? x / t : 0);
  const teorico = (v, f) => (teo?.estable ? `<small>${S('calculado', 'teórico')} ${f(v)}</small>` : '');
  if (esSimple()) {
    const esperaMin = st.inicios ? st.esperaTotal / st.inicios : 0;
    el.innerHTML = `
      <div class="sim-stat"><span>Tiempo simulado</span><strong>${hh} h ${String(mm).padStart(2, '0')} min</strong></div>
      <div class="sim-stat vivo"><span>En fila ahora</span><strong>${sim.fila.length}</strong></div>
      <div class="sim-stat"><span>Atendidos</span><strong>${st.atendidos}</strong>${sim.params.K !== null ? `<small>se fueron ${st.rechazados}</small>` : ''}</div>
      <div class="sim-stat"><span>Personas en fila (promedio)</span><strong>${fmtPersonas(prom(st.areaQ))}</strong>${teorico(teo?.Lq, fmtPersonas)}</div>
      <div class="sim-stat"><span>Espera promedio</span><strong>${fmtDuracion(esperaMin / 60)}</strong>${teorico(teo?.Wq, fmtDuracion)}</div>`;
    return;
  }
  el.innerHTML = `
    <div class="sim-stat"><span>Tiempo simulado</span><strong>${hh} h ${String(mm).padStart(2, '0')} min</strong></div>
    <div class="sim-stat vivo"><span>En fila ahora</span><strong>${sim.fila.length}</strong></div>
    <div class="sim-stat vivo"><span>En el sistema ahora</span><strong>${enSistema()}</strong></div>
    <div class="sim-stat"><span>Atendidos</span><strong>${st.atendidos}</strong>${sim.params.K !== null ? `<small>rechazados ${st.rechazados}</small>` : ''}</div>
    <div class="sim-stat"><span>L<sub>q</sub> observado</span><strong>${fmt(prom(st.areaQ), 3)}</strong>${teorico(teo?.Lq, (v) => fmt(v, 3))}</div>
    <div class="sim-stat"><span>L observado</span><strong>${fmt(prom(st.areaL), 3)}</strong>${teorico(teo?.L, (v) => fmt(v, 3))}</div>
    <div class="sim-stat"><span>W<sub>q</sub> observado</span><strong>${fmt(st.inicios ? st.esperaTotal / st.inicios : 0, 2)} min</strong>${teorico(teo?.Wq, (v) => `${fmt(v * 60, 2)} min`)}</div>`;
}
