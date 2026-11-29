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

/** Bloque de fórmula: expresión general + sustitución con valores + nota opcional. */
function formula(general, sustituida, nota) {
  return `
    <div class="formula">
      <div class="tex" data-tex="${esc(general)}"></div>
      ${sustituida ? `<div class="tex tex-sust" data-tex="${esc(sustituida)}"></div>` : ''}
      ${nota ? `<div class="formula-nota">${nota}</div>` : ''}
    </div>`;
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
