/* ============================================================
   Enrutador de páginas públicas de OptiMarket
   Solo controla la landing cuando no está visible la app/login.
   ============================================================ */

const $landingLinks = [...document.querySelectorAll('[data-landing-route]')];
const $landingNavigation = document.getElementById('landingNavigation');
const $landingMenuToggle = document.getElementById('landingMenuToggle');
const $landingContent = document.getElementById('landingContent');
const TITULOS_LANDING = {
  inicio: 'Inicio',
  inventarios: 'Inventarios',
  decisiones: 'Decisiones',
  colas: 'Colas',
  'como-funciona': 'Cómo funciona',
  acerca: 'Acerca de',
};
const vistasLanding = new Map();
let cargaActual = 0;

function rutaLanding() {
  return location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'inicio';
}

function cerrarMenuLanding() {
  $landingNavigation.classList.remove('abierta');
  $landingMenuToggle.setAttribute('aria-expanded', 'false');
  $landingMenuToggle.setAttribute('aria-label', 'Abrir navegación');
}

function alternarMenuLanding() {
  const abierto = $landingMenuToggle.getAttribute('aria-expanded') !== 'true';
  $landingNavigation.classList.toggle('abierta', abierto);
  $landingMenuToggle.setAttribute('aria-expanded', String(abierto));
  $landingMenuToggle.setAttribute('aria-label', abierto ? 'Cerrar navegación' : 'Abrir navegación');
}

function renderizarAcerca() {
  const proyecto = PROYECTO;
  const $landingProjectData = document.getElementById('landingProjectData');
  const $landingTeam = document.getElementById('landingTeam');
  const datos = [
    ['Materia', proyecto.materia],
    ['Universidad', proyecto.universidad],
    ['Carrera', proyecto.carrera],
    ['Docente', proyecto.docente],
    ['Gestión', proyecto.gestion],
    ['Grupo', proyecto.grupo],
  ];

  $landingProjectData.innerHTML = datos.map(([etiqueta, valor]) =>
    `<div><dt>${etiqueta}</dt><dd>${esc(valor)}</dd></div>`).join('');
  $landingTeam.innerHTML = proyecto.integrantes.map((integrante) => {
    const iniciales = integrante.nombre.split(/\s+/).filter(Boolean).slice(0, 2)
      .map((parte) => parte[0].toUpperCase()).join('');
    return `<div class="landing-team-member">
      <span class="landing-team-avatar">${esc(iniciales)}</span>
      <div><strong>${esc(integrante.nombre)}</strong><span>${esc(integrante.rol || '')}</span></div>
    </div>`;
  }).join('');
}

function cargarVistaLanding(ruta) {
  if (!vistasLanding.has(ruta)) {
    const carga = fetch(`/landing/${ruta}.html`)
      .then((respuesta) => {
        if (!respuesta.ok) throw new Error(`Error ${respuesta.status} cargando la vista "${ruta}".`);
        return respuesta.text();
      })
      .catch((error) => {
        vistasLanding.delete(ruta);
        throw error;
      });
    vistasLanding.set(ruta, carga);
  }
  return vistasLanding.get(ruta);
}

async function mostrarVistaLanding() {
  if (document.getElementById('landing').hidden) return;
  cerrarMenuLanding();
  const carga = ++cargaActual;

  let ruta = rutaLanding();
  if (!Object.prototype.hasOwnProperty.call(TITULOS_LANDING, ruta)) {
    history.replaceState(null, '', `${location.pathname}${location.search}#/inicio`);
    ruta = 'inicio';
  }

  $landingLinks.forEach((enlace) => {
    const activo = enlace.dataset.landingRoute === ruta;
    enlace.classList.toggle('activo', activo);
    if (activo) enlace.setAttribute('aria-current', 'page');
    else enlace.removeAttribute('aria-current');
  });

  document.title = `${TITULOS_LANDING[ruta]} · OptiMarket`;
  $landingContent.setAttribute('aria-busy', 'true');
  try {
    const html = await cargarVistaLanding(ruta);
    if (carga !== cargaActual || document.getElementById('landing').hidden) return;

    const plantilla = document.createElement('template');
    plantilla.innerHTML = html;
    const vistas = plantilla.content.querySelectorAll(`[data-landing-view="${ruta}"]`);
    if (!vistas.length) throw new Error(`La vista "${ruta}" no contiene una sección válida.`);
    plantilla.content.querySelectorAll('[data-landing-view]').forEach((vista) => { vista.hidden = false; });
    $landingContent.replaceChildren(plantilla.content);

    if (ruta === 'acerca') renderizarAcerca();
    if (typeof renderTex === 'function') renderTex($landingContent);
  } catch (error) {
    if (carga !== cargaActual || document.getElementById('landing').hidden) return;
    console.error('No se pudo cargar la vista pública.', error);
    $landingContent.innerHTML = '<section class="landing-section" role="alert"><p>No se pudo cargar esta sección. Recarga la página para intentarlo de nuevo.</p></section>';
  } finally {
    if (carga === cargaActual) $landingContent.removeAttribute('aria-busy');
  }
}

$landingMenuToggle.addEventListener('click', alternarMenuLanding);
$landingLinks.forEach((enlace) => enlace.addEventListener('click', cerrarMenuLanding));
document.addEventListener('keydown', (evento) => {
  if (evento.key === 'Escape') cerrarMenuLanding();
});
window.addEventListener('hashchange', mostrarVistaLanding);
window.addEventListener('landingmostrar', mostrarVistaLanding);
mostrarVistaLanding();

/* =========================================================
   INICIO · Componente animado .hv (escenas Inventarios/Colas/Decisiones)
   Añadir al final de landing.js
   Se reinicializa cada vez que se monta la vista "inicio".
   ========================================================= */
(function () {
  function initHeroEscenas() {
    const root = document.querySelector('.hv');
    if (!root || root.dataset.hvInit === '1') return;
    root.dataset.hvInit = '1';

    const scenes = root.querySelectorAll('.sc');
    const caps   = root.querySelectorAll('.hv-cap');
    const tabs   = root.querySelectorAll('.hv-nav button');

    function show(n) {
      scenes.forEach((s, k) => s.classList.toggle('on', k === n));
      caps.forEach((c, k) => c.classList.toggle('on', k === n));
      tabs.forEach(t => t.setAttribute('aria-selected', 'false'));
      void root.offsetWidth; // reinicia la barra de progreso
      tabs[n].setAttribute('aria-selected', 'true');
    }

    tabs.forEach((t, k) => {
      t.addEventListener('click', () => show(k));
      t.addEventListener('animationend', () => show((k + 1) % tabs.length));
    });
  }

  // Primera ejecución + cada vez que el router monta la vista
  initHeroEscenas();
  window.addEventListener('hashchange', () => {
    // el router hace replaceChildren: esperamos un tick para enganchar el nuevo .hv
    requestAnimationFrame(initHeroEscenas);
  });
  window.addEventListener('landingmostrar', () => {
    requestAnimationFrame(initHeroEscenas);
  });
})();