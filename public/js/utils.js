/* ============================================================
   Utilidades compartidas por todas las vistas
   ============================================================ */

const vistas = {};          // cada archivo de vista registra aquí su función
let graficos = [];          // instancias de Chart.js activas

const $contenido = document.getElementById('contenido');

// ---------- Formato ----------
const fmt = (n, dec = 2) =>
  Number(n).toLocaleString('es-BO', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const fmtBs = (n) => 'Bs ' + fmt(n, 2);
const fmtNum = (n) => Number(n).toLocaleString('es-BO');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Formato para personas (modo simple) ----------
/** Unidades enteras: 22,4 → «22». */
const fmtEntero = (n) => fmtNum(Math.round(n));

/** Personas promedio: 0,3 → «menos de 1» · 2,6 → «3». */
function fmtPersonas(n) {
  if (n < 0.005) return '0';
  if (n < 1) return 'menos de 1';
  return fmtEntero(n);
}

/** Duración en horas → «45 s», «2 min 10 s», «1 h 5 min». */
function fmtDuracion(horas) {
  const seg = Math.round(horas * 3600);
  if (seg < 1) return 'menos de 1 s';
  if (seg < 60) return `${seg} s`;
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  return s ? `${m} min ${s} s` : `${m} min`;
}

/** Espera para usar dentro de una frase: «menos de 1 minuto», «2 min 10 s». */
const fraseEspera = (horas) => (horas * 60 < 1 ? 'menos de 1 minuto' : fmtDuracion(horas));

/** Porcentaje sin decimales innecesarios (recibe una fracción): 0,4567 → «46 %». */
function fmtPct(fraccion) {
  const p = fraccion * 100;
  if (p > 0 && p < 1) return 'menos de 1 %';
  if (p > 99 && p < 100) return 'más de 99 %';
  return `${Math.round(p)} %`;
}

/** Bolivianos redondeados: montos ≥ 100 sin centavos y sin «,00» innecesarios. */
function fmtBsSimple(n) {
  const r = Math.round(n * 100) / 100;
  if (Math.abs(r) >= 100 || Number.isInteger(r)) return 'Bs ' + fmt(Math.round(r), 0);
  return 'Bs ' + fmt(r, 2);
}

// Frases de cajas y clientes
const cajasN = (n) => `${n} caja${n === 1 ? '' : 's'}`;
const cajasAbiertas = (n) => `${cajasN(n)} abierta${n === 1 ? '' : 's'}`;
const momentoDelDia = (h) => (h < 12 ? 'En la mañana' : h < 14 ? 'A mediodía' : h < 19 ? 'En la tarde' : 'En la noche');

function fraseLlegadas(lambda) {
  if (lambda < 1) return 'llega menos de 1 cliente por hora';
  const n = Math.round(lambda);
  return n === 1 ? 'llega más o menos 1 cliente por hora' : `llegan unos ${n} clientes por hora`;
}

const fmtClientesHora = (lambda) => (lambda < 1 ? 'menos de 1' : fmtEntero(lambda));

function fmtFechaHora(s) {
  const [f, h] = s.split(' ');
  const [a, m, d] = f.split('-');
  return `${d}/${m}/${a} ${h.slice(0, 5)}`;
}

/** Ícono Lucide (se convierte en SVG automáticamente). */
const ico = (nombre, clase = '') => `<i data-lucide="${nombre}"${clase ? ` class="${clase}"` : ''}></i>`;

// ---------- API ----------
async function api(ruta, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch('/api' + ruta, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw Object.assign(new Error('No se pudo conectar con el servidor. ¿Está en ejecución?'), { errores: {} });
  }
  let datos = null;
  try { datos = await res.json(); } catch { /* sin cuerpo */ }
  if (res.status === 401 && !ruta.startsWith('/auth/')) {
    window.dispatchEvent(new CustomEvent('sesionexpirada'));
  }
  if (!res.ok) {
    const err = new Error(datos?.error || `Error ${res.status}`);
    err.errores = datos?.errores || {};
    err.status = res.status;
    throw err;
  }
  return datos;
}

// ---------- Tema claro / oscuro ----------
const cssVar = (nombre) => getComputedStyle(document.documentElement).getPropertyValue(nombre).trim();

const COLOR = {
  primario: '#2563eb', acento: '#059669', naranja: '#f08c2e', morado: '#7c3aed',
  peligro: '#e11d48', grid: '#eef1f6', suave: '#9db8f5', suaveFuerte: '#1d4ed8', neutro: '#c3cbdb',
};

function temaActual() { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }

function aplicarTemaGraficos() {
  const oscuro = temaActual() === 'dark';
  Object.assign(COLOR, {
    primario: cssVar('--primary') || COLOR.primario,
    acento: cssVar('--accent') || COLOR.acento,
    peligro: cssVar('--danger') || COLOR.peligro,
    morado: cssVar('--violet') || COLOR.morado,
    grid: cssVar('--chart-grid') || COLOR.grid,
    suave: oscuro ? '#3b5a9a' : '#a9c2f7',
    suaveFuerte: oscuro ? '#8fb4ff' : '#1d4ed8',
    neutro: oscuro ? '#3a4763' : '#c9d1e0',
  });
  if (window.Chart) {
    Chart.defaults.font.family = "'Inter Variable', 'Inter', system-ui, sans-serif";
    Chart.defaults.color = cssVar('--chart-text');
    Chart.defaults.borderColor = COLOR.grid;
    Chart.defaults.plugins.legend.display = false;
    Chart.defaults.maintainAspectRatio = false;
    Object.assign(Chart.defaults.plugins.tooltip, {
      backgroundColor: oscuro ? '#1e293b' : '#0f172a',
      borderColor: oscuro ? '#334155' : '#0f172a',
      borderWidth: 1, padding: 10, cornerRadius: 8, titleFont: { weight: '600' }, boxPadding: 4,
    });
  }
}

function cambiarTema(tema) {
  document.documentElement.setAttribute('data-theme', tema);
  try { localStorage.setItem('tema', tema); } catch { /* almacenamiento no disponible */ }
  aplicarTemaGraficos();
  window.dispatchEvent(new CustomEvent('temacambiado'));
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-tema-toggle]')) cambiarTema(temaActual() === 'dark' ? 'light' : 'dark');
});
aplicarTemaGraficos();

// ---------- Modo práctica (tutoriales de «aprender haciendo») ----------
// Mientras está activo, cobrar una venta o registrar un pedido NO se guarda: se simula.
const modoPractica = { activo: false, eventos: new Set() };

/** Vista actual según la URL: 'dashboard', 'caja', 'colas'… */
const vistaActual = () => location.hash.replace('#/', '').split(/[/?]/)[0] || 'dashboard';

// ---------- Modo simple / académico ----------
// El modo simple (predeterminado) usa lenguaje de negocio y pliega las fórmulas;
// el modo académico muestra toda la notación de Investigación Operativa.
const esAcademico = () => document.documentElement.getAttribute('data-modo') === 'academico';
const esSimple = () => !esAcademico();
/** Texto según el modo: S('Cantidad ideal a pedir', 'Q*'). */
const S = (simple, academico) => (esAcademico() ? academico : simple);

function sincronizarBotonesModo() {
  const modo = esAcademico() ? 'academico' : 'simple';
  document.querySelectorAll('[data-modo-set]').forEach((b) =>
    b.setAttribute('aria-pressed', String(b.dataset.modoSet === modo)));
}

function cambiarModo(modo) {
  if (modo !== 'simple' && modo !== 'academico') return;
  if ((modo === 'academico') === esAcademico()) return;
  document.documentElement.setAttribute('data-modo', modo);
  try { localStorage.setItem('modo', modo); } catch { /* almacenamiento no disponible */ }
  sincronizarBotonesModo();
  window.dispatchEvent(new CustomEvent('modocambiado'));
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-modo-set]');
  if (b) cambiarModo(b.dataset.modoSet);
});
sincronizarBotonesModo();

// ---------- Ayudas «?» con tooltip de una línea ----------
const GLOSARIO = {
  stock: 'Stock: unidades que tienes ahora mismo en el local.',
  reorden: 'Punto de reorden: cuando el stock llegue a este número, haz el pedido para no quedarte sin producto.',
  cantidad: 'Cantidad ideal a pedir: el tamaño de pedido con el que gastas menos al año entre hacer pedidos y guardar mercadería.',
  frecuencia: 'Cada cuántos días pedir: tiempo entre un pedido y el siguiente si siempre pides la cantidad ideal.',
  pedidosAnio: 'Pedidos al año: cuántas veces al año harás un pedido si pides siempre la cantidad ideal.',
  gasto: 'Gasto anual estimado: lo que te cuesta al año comprar el producto, hacer los pedidos y tenerlo guardado.',
  estado: 'Bien: hay stock de sobra · Pedir pronto: en una semana o menos toca pedir · Pedir ya: llegaste al punto de reorden · Agotado: no queda nada.',
  ahorro: 'Ahorro anual: lo que ahorras al año si pides la cantidad ideal en vez de pedir un mes de ventas cada vez.',
  demanda: 'Ventas al año: cuántas unidades de este producto vendes en un año.',
  costoPedido: 'Costo de hacer un pedido: transporte, llamadas y trámites que pagas cada vez que pides (sin contar la mercadería).',
  precio: 'Precio de compra: lo que te cobra el proveedor por cada unidad.',
  costoGuardar: 'Costo de guardar: lo que te cuesta tener el producto almacenado un año (espacio, mermas, dinero parado), como % de su precio.',
  entrega: 'Días de entrega: cuántos días tarda el proveedor desde que haces el pedido hasta que llega.',
  llegadas: 'Clientes por hora: cuántos clientes llegan en promedio a esa hora, calculado con tus ventas de los últimos 30 días.',
  espera: 'Tiempo de espera promedio: cuánto espera un cliente en la fila antes de que empiecen a atenderlo.',
  fila: 'Personas en fila en promedio: cuántos clientes hay esperando, sin contar a los que ya están siendo atendidos.',
  cajasRec: 'Cajas recomendadas: la cantidad de cajas abiertas que da el menor costo, sumando sueldos y el costo de hacer esperar.',
  costoHora: 'Costo por hora: sueldo de los cajeros más lo que pierdes por tener clientes esperando.',
  tiempoAtencion: 'Tiempo de atención: cuántos minutos tarda en promedio un cajero en cobrarle a un cliente.',
  cajasAbiertas: 'Cajas abiertas: cuántas cajas con cajero tienes funcionando a esa hora.',
  capacidad: 'Capacidad máxima: cuántas personas caben en la zona de cajas; si está llena, el siguiente cliente se va. Vacío = sin límite.',
  sueldoCajero: 'Sueldo del cajero: lo que pagas por una hora de trabajo de un cajero.',
  costoEspera: 'Costo de hacer esperar: cuánto estimas que pierdes por cada hora que un cliente pasa en la fila (molestia, clientes que no vuelven).',
  ocupacion: 'Ocupación: porcentaje del tiempo en que los cajeros están atendiendo a alguien.',
  demandaReal: 'Ventas al año según tus ventas: lo que venderías en un año al ritmo de los últimos días.',
  ganancia: 'Ganancia: lo que cobraste menos lo que te costó la mercadería vendida (no descuenta sueldos ni alquiler).',
  precioVenta: 'Precio de venta: lo que cobras al cliente por cada unidad. Debe ser mayor que el precio de compra.',
};

/** Ícono «?» con una explicación corta. Recibe una clave de GLOSARIO o un texto. */
function ayuda(clave) {
  const t = GLOSARIO[clave] || clave;
  return `<button type="button" class="ayuda-tip" data-tip="${esc(t)}" aria-label="${esc(t)}">?</button>`;
}

const $tip = document.createElement('div');
$tip.className = 'tooltip';
$tip.setAttribute('role', 'tooltip');
$tip.hidden = true;
document.body.appendChild($tip);
let tipActual = null;

function mostrarTip(el) {
  tipActual = el;
  $tip.textContent = el.dataset.tip;
  $tip.hidden = false;
  const r = el.getBoundingClientRect();
  const t = $tip.getBoundingClientRect();
  const margen = 8;
  let x = r.left + r.width / 2 - t.width / 2;
  x = Math.max(margen, Math.min(x, innerWidth - t.width - margen));
  let y = r.top - t.height - 8;
  $tip.classList.toggle('abajo', y < margen);
  if (y < margen) y = r.bottom + 8;
  $tip.style.left = `${x}px`;
  $tip.style.top = `${y}px`;
}
function ocultarTip() { tipActual = null; $tip.hidden = true; }

document.addEventListener('mouseover', (e) => { const el = e.target.closest('.ayuda-tip'); if (el) mostrarTip(el); });
document.addEventListener('mouseout', (e) => { if (e.target.closest('.ayuda-tip')) ocultarTip(); });
document.addEventListener('focusin', (e) => { const el = e.target.closest('.ayuda-tip'); if (el) mostrarTip(el); });
document.addEventListener('focusout', (e) => { if (e.target.closest('.ayuda-tip')) ocultarTip(); });
document.addEventListener('click', (e) => {
  const el = e.target.closest('.ayuda-tip');
  if (!el) { if (tipActual) ocultarTip(); return; }
  e.preventDefault();           // dentro de <label> no debe activar el campo
  e.stopPropagation();          // ni seleccionar la fila de una tabla
  if (tipActual === el && !$tip.hidden) ocultarTip(); else mostrarTip(el);
}, true);
window.addEventListener('scroll', ocultarTip, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') ocultarTip(); });

// ---------- Íconos Lucide: se renderizan solos cuando aparecen en el DOM ----------
let iconosPendientes = false;
function renderIconos() {
  iconosPendientes = false;
  if (window.lucide) lucide.createIcons({ attrs: { 'stroke-width': 2, 'aria-hidden': 'true' } });
}
new MutationObserver(() => {
  if (!iconosPendientes && document.querySelector('i[data-lucide]')) {
    iconosPendientes = true;
    requestAnimationFrame(renderIconos);
  }
}).observe(document.body, { childList: true, subtree: true });
renderIconos();

// ---------- Gráficos ----------
function limpiarGraficos() {
  graficos.forEach((g) => g.destroy());
  graficos = [];
}

function nuevoGrafico(canvasOId, config) {
  const el = typeof canvasOId === 'string' ? document.getElementById(canvasOId) : canvasOId;
  const g = new Chart(el, config);
  graficos.push(g);
  return g;
}

// ---------- Fórmulas (KaTeX) ----------
const L = String.raw;                                         // para escribir LaTeX sin duplicar "\"
const tex = (n, dec = 2) => fmt(n, dec).replace(/,/g, '{,}'); // número con coma decimal en LaTeX
// h con 2 a 4 decimales según haga falta (2,6 → 2,60 · 1,8575 → 1,8575)
const texH = (n) => Number(n)
  .toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
  .replace(/,/g, '{,}');

/** Bloque de fórmula siempre visible: expresión general + sustitución con valores + nota opcional. */
function formulaVisible(general, sustituida, nota) {
  return `
    <div class="formula">
      <div class="tex" data-tex="${esc(general)}"></div>
      ${sustituida ? `<div class="tex tex-sust" data-tex="${esc(sustituida)}"></div>` : ''}
      ${nota ? `<div class="formula-nota">${nota}</div>` : ''}
    </div>`;
}

/** Igual que formulaVisible, pero en modo simple queda plegada detrás de «Ver cálculo». */
function formula(general, sustituida, nota) {
  const html = formulaVisible(general, sustituida, nota);
  return esSimple() ? verCalculo(html) : html;
}

/** Contenido técnico plegado detrás de un botón pequeño. */
function verCalculo(html, etiqueta = 'Ver cálculo') {
  return `
    <details class="ver-calculo">
      <summary>${ico('calculator')} ${etiqueta}</summary>
      <div class="ver-calculo-cuerpo">${html}</div>
    </details>`;
}

function renderTex(raiz = document) {
  raiz.querySelectorAll('[data-tex]').forEach((el) => {
    const enLinea = el.classList.contains('tex-inline') || el.classList.contains('tex-celda');
    if (window.katex) katex.render(el.dataset.tex, el, { throwOnError: false, displayMode: !enLinea });
    else el.textContent = el.dataset.tex;
  });
}

// ---------- Componentes ----------
/** Estado vacío con ícono, título, texto y acción opcional. */
function estadoVacio({ icono = 'inbox', titulo, texto = '', accion = '', ok = false }) {
  return `
    <div class="vacio ${ok ? 'ok' : ''}">
      <div class="vacio-icono">${ico(icono)}</div>
      <strong>${titulo}</strong>
      ${texto ? `<p>${texto}</p>` : ''}
      ${accion}
    </div>`;
}

/** Tarjeta de resultado en modo simple: título con «?», valor grande, frase y cálculo plegado. */
function tarjetaSimple(titulo, clave, valor, texto, calculo = '', destacado = false) {
  return `
    <div class="card resultado ${destacado ? 'destacado' : ''}">
      <div class="resultado-titulo">${titulo} ${ayuda(clave)}</div>
      <div class="resultado-valor">${valor}</div>
      ${texto ? `<p class="resultado-texto">${texto}</p>` : ''}
      ${calculo ? verCalculo(calculo) : ''}
    </div>`;
}

/** Aviso con ícono. tipo: 'advertencia' | 'peligro' | 'info' */
function aviso(html, tipo = 'advertencia', extra = '') {
  const icono = { advertencia: 'alert-triangle', peligro: 'alert-octagon', info: 'info' }[tipo];
  const clase = { advertencia: '', peligro: 'aviso-peligro', info: 'aviso-info' }[tipo];
  return `<div class="aviso ${clase} ${extra}">${ico(icono)}<div>${html}</div></div>`;
}

// ---------- Errores de formulario ----------
function limpiarErroresForm(raiz) {
  raiz.querySelectorAll('.error').forEach((el) => (el.textContent = ''));
  raiz.querySelectorAll('.invalido').forEach((el) => el.classList.remove('invalido'));
}

function mostrarErrorCampo(raiz, campo, msg) {
  const el = raiz.querySelector(`[data-error="${campo}"]`);
  if (el) el.textContent = msg;
  raiz.querySelector(`[name="${campo}"]`)?.classList.add('invalido');
}

// ---------- Modal ----------
let alCerrarModal = null;

function abrirModal(html, { alCerrar } = {}) {
  cerrarModal();
  const fondo = document.createElement('div');
  fondo.className = 'modal-fondo';
  fondo.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  fondo.addEventListener('mousedown', (e) => { if (e.target === fondo) cerrarModal(); });
  fondo.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', cerrarModal));
  document.body.appendChild(fondo);
  document.body.classList.add('sin-scroll');
  alCerrarModal = alCerrar || null;
  (fondo.querySelector('input, select') || fondo.querySelector('.modal-footer button'))?.focus();
  return fondo.querySelector('.modal');
}

function cerrarModal() {
  const fondo = document.querySelector('.modal-fondo');
  if (!fondo) return;
  fondo.remove();
  document.body.classList.remove('sin-scroll');
  const cb = alCerrarModal;
  alCerrarModal = null;
  cb?.();
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarModal(); });

/** Diálogo de confirmación. Devuelve una promesa con true/false (cerrar = false). */
function confirmar({ titulo, mensaje, textoOk = 'Aceptar', peligro = false, icono }) {
  return new Promise((resolve) => {
    let respondido = false;
    const responder = (v) => { if (!respondido) { respondido = true; resolve(v); } };
    const m = abrirModal(`
      <div class="modal-header"><h3>${icono ? ico(icono) : ''}${esc(titulo)}</h3>
        <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${ico('x')}</button></div>
      <div class="modal-body">${mensaje}</div>
      <div class="modal-footer">
        <button class="btn" data-r="0">Cancelar</button>
        <button class="btn ${peligro ? 'btn-peligro' : 'btn-primario'}" data-r="1">${esc(textoOk)}</button>
      </div>`, { alCerrar: () => responder(false) });
    m.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => {
      responder(b.dataset.r === '1');
      cerrarModal();
    }));
  });
}

// ---------- Notificaciones (toasts) ----------
function toast(mensaje, tipo = 'ok') {
  const cont = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = `toast toast-${tipo}`;
  t.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  const icono = { ok: 'check-circle-2', error: 'x-circle', info: 'info' }[tipo] || 'info';
  t.innerHTML = `${ico(icono)}<span></span><button aria-label="Cerrar notificación">${ico('x')}</button>`;
  t.querySelector('span').textContent = mensaje;
  const quitar = () => { t.classList.remove('visible'); setTimeout(() => t.remove(), 250); };
  t.querySelector('button').addEventListener('click', quitar);
  cont.appendChild(t);
  while (cont.children.length > 4) cont.firstElementChild.remove();
  requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('visible')));
  setTimeout(quitar, tipo === 'error' ? 5500 : 3500);
}
