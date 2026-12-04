/* ============================================================
   Minimarket IO II – Arranque, sesión y enrutador
   Vistas: vistas/dashboard.js, inventarios.js, caja.js, colas.js, acerca.js
   ============================================================ */

const $app = document.getElementById('app');
const $login = document.getElementById('login');
const $landing = document.getElementById('landing');
const $titulo = document.getElementById('tituloPagina');
const $sidebar = document.getElementById('sidebar');
const $overlay = document.getElementById('overlay');

let usuarioActual = null;

// Títulos según el modo: [simple, académico]
const TITULOS = {
  dashboard: ['Inicio', 'Dashboard'],
  inventarios: ['Inventario', 'Inventarios'],
  decisiones: ['Decisiones de compra', 'Decisiones de compra'],
  caja: ['Caja / Ventas', 'Caja / Ventas'],
  pedidos: ['Pedidos', 'Pedidos'],
  colas: ['Atención en caja', 'Colas'],
  acerca: ['Acerca del proyecto', 'Acerca del proyecto'],
};
const tituloVista = (v) => S(...TITULOS[v]);

// ---------- Enrutador ----------
let navegacionId = 0;

async function navegar() {
  if (!usuarioActual) return;
  const id = ++navegacionId;
  const ruta = location.hash.replace('#/', '').split(/[/?]/)[0] || 'dashboard';
  const vista = vistas[ruta] ? ruta : 'dashboard';

  document.querySelectorAll('.nav a').forEach((a) => {
    const activo = a.dataset.ruta === vista;
    a.classList.toggle('activo', activo);
    if (activo) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $titulo.textContent = tituloVista(vista);
  document.title = `${tituloVista(vista)} · OptiMarket`;
  cerrarMenu();
  cerrarModal();
  limpiarGraficos();
  $contenido.classList.remove('entrando');
  $contenido.innerHTML = '<div class="cargando"><span class="spinner"></span> Cargando…</div>';

  try {
    await vistas[vista]();
    if (id !== navegacionId) return;
    // Animación de entrada solo al cambiar de vista (no en recálculos internos)
    void $contenido.offsetWidth;
    $contenido.classList.add('entrando');
    setTimeout(() => { if (id === navegacionId) $contenido.classList.remove('entrando'); }, 900);
    window.dispatchEvent(new CustomEvent('vistalista', { detail: { vista } }));
  } catch (err) {
    if (id !== navegacionId || err.status === 401) return;
    console.error(err);
    $contenido.innerHTML = aviso(`No se pudo cargar la información: ${esc(err.message)}`, 'peligro');
  }
}

window.addEventListener('hashchange', navegar);
// Al cambiar el tema se vuelve a dibujar la vista para que los gráficos tomen los nuevos colores
window.addEventListener('temacambiado', () => { if (usuarioActual) navegar(); });
// Al cambiar entre modo simple y académico se vuelve a dibujar la vista con el otro nivel de detalle
window.addEventListener('modocambiado', () => {
  if (!usuarioActual) return;
  navegar();
  toast(esAcademico() ? 'Modo académico: se muestran fórmulas y tablas completas' : 'Modo simple: frases claras, fórmulas en «Ver cálculo»', 'info');
});

// ---------- Menú lateral (móvil) ----------
function cerrarMenu() {
  $sidebar.classList.remove('abierta');
  $overlay.classList.remove('visible');
}
document.getElementById('menuBtn').addEventListener('click', () => {
  $sidebar.classList.add('abierta');
  $overlay.classList.add('visible');
});
$overlay.addEventListener('click', cerrarMenu);

document.getElementById('fechaHoy').textContent = new Date().toLocaleDateString('es-BO', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
});

// ---------- Menú de usuario ----------
const $btnUsuario = document.getElementById('btnUsuario');
const $menuUsuario = document.getElementById('menuUsuario');

function alternarMenuUsuario(abrir = $menuUsuario.hidden) {
  $menuUsuario.hidden = !abrir;
  $btnUsuario.setAttribute('aria-expanded', String(abrir));
}
$btnUsuario.addEventListener('click', (e) => { e.stopPropagation(); alternarMenuUsuario(); });
document.addEventListener('click', (e) => { if (!e.target.closest('.menu-usuario')) alternarMenuUsuario(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') alternarMenuUsuario(false); });

document.getElementById('btnSalir').addEventListener('click', async () => {
  alternarMenuUsuario(false);
  try { await api('/auth/logout', { method: 'POST' }); } catch { /* igual se cierra en el cliente */ }
  mostrarLanding();
  toast('Sesión cerrada', 'info');
});

document.getElementById('btnAyuda').addEventListener('click', () => abrirPanelAyuda());
document.getElementById('btnGuiame').addEventListener('click', () => iniciarGuia(vistaActual()));

document.getElementById('btnTutorial').addEventListener('click', () => {
  alternarMenuUsuario(false);
  iniciarTour();
});

document.getElementById('btnCambiarClave').addEventListener('click', () => {
  alternarMenuUsuario(false);
  const m = abrirModal(`
    <form novalidate>
      <div class="modal-header"><h3>${ico('key-round')} Cambiar contraseña</h3>
        <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${ico('x')}</button></div>
      <div class="modal-body">
        <div class="form-grid" style="grid-template-columns:minmax(0,1fr)">
          <label class="campo"><span>Contraseña actual</span>
            <input name="actual" type="password" autocomplete="current-password" required />
            <small class="error" data-error="actual"></small></label>
          <label class="campo"><span>Nueva contraseña</span>
            <input name="nueva" type="password" autocomplete="new-password" minlength="6" required />
            <small class="ayuda">Mínimo 6 caracteres.</small>
            <small class="error" data-error="nueva"></small></label>
          <label class="campo"><span>Repetir nueva contraseña</span>
            <input name="repetir" type="password" autocomplete="new-password" required />
            <small class="error" data-error="repetir"></small></label>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-cerrar>Cancelar</button>
        <button type="submit" class="btn btn-primario">Guardar</button>
      </div>
    </form>`);
  const form = m.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    limpiarErroresForm(form);
    const d = Object.fromEntries(new FormData(form));
    if (d.nueva !== d.repetir) return mostrarErrorCampo(form, 'repetir', 'Las contraseñas no coinciden.');
    try {
      await api('/auth/clave', { method: 'POST', body: { actual: d.actual, nueva: d.nueva } });
      cerrarModal();
      toast('Contraseña actualizada');
    } catch (err) {
      Object.entries(err.errores || {}).forEach(([k, msg]) => mostrarErrorCampo(form, k, msg));
      if (!Object.keys(err.errores || {}).length) toast(err.message, 'error');
    }
  });
});

// ---------- Login ----------
function mostrarLanding() {
  usuarioActual = null;
  cerrarModal();
  limpiarGraficos();
  $app.hidden = true;
  $login.hidden = true;
  $landing.hidden = false;
  document.title = 'OptiMarket';
  window.dispatchEvent(new CustomEvent('landingmostrar'));
}

function mostrarLogin(mensaje) {
  usuarioActual = null;
  cerrarTour();
  cerrarPanelAyuda();
  cerrarModal();
  limpiarGraficos();
  $app.hidden = true;
  $landing.hidden = true;
  $login.hidden = false;
  const err = document.getElementById('loginError');
  err.hidden = !mensaje;
  if (mensaje) err.innerHTML = `${ico('alert-octagon')}<div>${esc(mensaje)}</div>`;
  document.title = 'Iniciar sesión · OptiMarket';
  setTimeout(() => document.querySelector('#formLogin [name=usuario]')?.focus(), 50);
}

function mostrarApp(usuario) {
  usuarioActual = usuario;
  $landing.hidden = true;
  $login.hidden = true;
  $app.hidden = false;
  document.getElementById('nombreUsuario').textContent = usuario.usuario;
  document.getElementById('avatarUsuario').textContent = (usuario.nombre || usuario.usuario).charAt(0).toUpperCase();
  navegar().then(() => { if (!tourVisto()) iniciarTour(); });
}

document.addEventListener('click', (evento) => {
  if (evento.target.closest('[data-show-login]')) mostrarLogin();
});

document.querySelectorAll('[data-show-landing]').forEach((boton) => {
  boton.addEventListener('click', () => mostrarLanding());
});

window.addEventListener('sesionexpirada', () => {
  if (usuarioActual) mostrarLogin('Tu sesión expiró. Vuelve a iniciar sesión.');
});

document.getElementById('verClave').addEventListener('click', (e) => {
  const input = document.querySelector('#formLogin [name=clave]');
  const ver = input.type === 'password';
  input.type = ver ? 'text' : 'password';
  e.currentTarget.innerHTML = ico(ver ? 'eye-off' : 'eye');
  e.currentTarget.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña');
});

document.getElementById('formLogin').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const err = document.getElementById('loginError');
  limpiarErroresForm(form);
  err.hidden = true;
  const datos = Object.fromEntries(new FormData(form));
  if (!datos.usuario.trim()) return mostrarErrorCampo(form, 'usuario', 'Ingresa tu usuario.');
  if (!datos.clave) return mostrarErrorCampo(form, 'clave', 'Ingresa tu contraseña.');

  const btn = document.getElementById('btnLogin');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Ingresando…';
  try {
    const r = await api('/auth/login', { method: 'POST', body: datos });
    form.reset();
    mostrarApp(r.usuario);
    toast(`Bienvenido, ${r.usuario.nombre || r.usuario.usuario}`);
  } catch (ex) {
    err.hidden = false;
    err.innerHTML = `${ico('alert-octagon')}<div>${esc(ex.message)}</div>`;
    form.querySelector('[name=clave]').select();
  } finally {
    btn.disabled = false;
    btn.innerHTML = `${ico('log-in')} Entrar`;
  }
});

// ---------- Arranque ----------
(async function iniciar() {
  try {
    const r = await api('/auth/yo');
    mostrarApp(r.usuario);
  } catch (err) {
    if (err.status === 401) mostrarLanding();
    else mostrarLogin(err.message);
  }
})();
