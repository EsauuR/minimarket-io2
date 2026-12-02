/* ============================================================
   Tour guiado de bienvenida (globos paso a paso)
   Se muestra la primera vez y se puede repetir desde el menú de usuario.
   ============================================================ */

const PASOS_TOUR = [
  {
    titulo: '¡Bienvenido!',
    texto: 'Este sistema te dice qué productos pedir, cuánto pedir y cuántas cajas abrir, usando tus propias ventas. Te mostramos lo principal en 5 pasos.',
    icono: 'store',
  },
  {
    objetivo: '.nav',
    titulo: 'El menú',
    texto: 'Aquí están las secciones: Inicio (resumen del día), Inventario (qué y cuánto pedir), Caja / Ventas (cobrar con carrito), Pedidos (mercadería en camino) y Atención en caja (cuántas cajas abrir).',
    icono: 'menu',
  },
  {
    objetivo: '#cardReponer',
    titulo: 'Qué hacer hoy',
    texto: 'En el inicio verás los productos que se están acabando y cuántas unidades pedir. Con «Registrar pedido» lo anotas como pendiente; cuando llegue, márcalo como recibido en Pedidos y se suma a tu stock.',
    icono: 'package-search',
  },
  {
    objetivo: '#modoSwitch',
    titulo: 'Modo simple o académico',
    texto: 'El modo simple usa frases claras y esconde las fórmulas detrás de «Ver cálculo». El modo académico muestra todas las fórmulas, símbolos y tablas de Investigación Operativa.',
    icono: 'graduation-cap',
  },
  {
    objetivo: '#btnUsuario',
    titulo: '¿Tienes dudas?',
    texto: 'Pasa el cursor (o toca) los íconos «?» para ver qué significa cada dato. Y si quieres repetir este recorrido, está en tu menú de usuario: «Ver tutorial».',
    icono: 'help-circle',
  },
];

const tour = { paso: 0, raiz: null, foco: null, globo: null, objetivo: null };

function tourVisto() {
  try { return localStorage.getItem('tourVisto') === '1'; } catch { return true; }
}
function marcarTourVisto() {
  try { localStorage.setItem('tourVisto', '1'); } catch { /* almacenamiento no disponible */ }
}

/** Empieza el tour en el Inicio (donde están los elementos que se señalan). */
async function iniciarTour() {
  cerrarTour();
  const ruta = location.hash.replace('#/', '').split(/[/?]/)[0] || 'dashboard';
  if (ruta !== 'dashboard') {
    await new Promise((resolve) => {
      const listo = () => { window.removeEventListener('vistalista', listo); resolve(); };
      window.addEventListener('vistalista', listo);
      location.hash = '#/dashboard';
      setTimeout(listo, 4000); // por si la vista no termina de cargar
    });
  }
  tour.raiz = document.createElement('div');
  tour.raiz.className = 'tour';
  tour.raiz.innerHTML = `
    <div class="tour-bloqueo"></div>
    <div class="tour-foco" hidden></div>
    <div class="tour-globo" role="dialog" aria-modal="true" aria-labelledby="tourTitulo"></div>`;
  document.body.appendChild(tour.raiz);
  tour.foco = tour.raiz.querySelector('.tour-foco');
  tour.globo = tour.raiz.querySelector('.tour-globo');
  tour.raiz.querySelector('.tour-bloqueo').addEventListener('click', () => {}); // bloquea clics al fondo
  window.addEventListener('resize', posicionarTour);
  window.addEventListener('scroll', posicionarTour, true);
  document.addEventListener('keydown', teclaTour);
  mostrarPaso(0);
}

function cerrarTour(completo = false) {
  if (!tour.raiz) return;
  tour.raiz.remove();
  tour.raiz = null;
  window.removeEventListener('resize', posicionarTour);
  window.removeEventListener('scroll', posicionarTour, true);
  document.removeEventListener('keydown', teclaTour);
  marcarTourVisto();
  if (completo) toast('¡Listo! Puedes volver a ver el tutorial desde tu menú de usuario', 'info');
}

function teclaTour(e) {
  if (e.key === 'Escape') cerrarTour();
  else if (e.key === 'ArrowRight') mostrarPaso(tour.paso + 1);
  else if (e.key === 'ArrowLeft' && tour.paso > 0) mostrarPaso(tour.paso - 1);
}

/** Un objetivo cuenta solo si se ve (p. ej. el menú lateral está oculto en el celular). */
function objetivoVisible(sel) {
  const el = sel && document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth ? el : null;
}

function mostrarPaso(n) {
  if (!tour.raiz) return;
  if (n >= PASOS_TOUR.length) return cerrarTour(true);
  tour.paso = Math.max(0, n);
  const p = PASOS_TOUR[tour.paso];
  const ultimo = tour.paso === PASOS_TOUR.length - 1;
  tour.objetivo = objetivoVisible(p.objetivo);
  if (tour.objetivo) tour.objetivo.scrollIntoView({ block: 'nearest', behavior: 'instant' });

  tour.globo.innerHTML = `
    <div class="tour-cabecera">
      <span class="tour-icono">${ico(p.icono)}</span>
      <span class="tour-contador">Paso ${tour.paso + 1} de ${PASOS_TOUR.length}</span>
      <button type="button" class="btn-icono" data-tour="cerrar" aria-label="Cerrar tutorial">${ico('x')}</button>
    </div>
    <h3 id="tourTitulo">${p.titulo}</h3>
    <p>${p.texto}</p>
    <div class="tour-puntos" aria-hidden="true">${PASOS_TOUR.map((_, i) => `<i class="${i === tour.paso ? 'activo' : ''}"></i>`).join('')}</div>
    <div class="tour-acciones">
      <button type="button" class="btn btn-fantasma" data-tour="cerrar">Saltar</button>
      <span></span>
      ${tour.paso > 0 ? `<button type="button" class="btn" data-tour="atras">${ico('arrow-left')} Anterior</button>` : ''}
      <button type="button" class="btn btn-primario" data-tour="sig">${ultimo ? `${ico('check')} Terminar` : `Siguiente ${ico('arrow-right')}`}</button>
    </div>`;
  tour.globo.querySelectorAll('[data-tour]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.tour;
    if (a === 'cerrar') cerrarTour();
    else if (a === 'atras') mostrarPaso(tour.paso - 1);
    else mostrarPaso(tour.paso + 1);
  }));
  posicionarTour();
  tour.globo.querySelector('[data-tour=sig]').focus();
}

function posicionarTour() {
  if (!tour.raiz) return;
  const g = tour.globo;
  const margen = 12;
  const el = tour.objetivo;
  g.classList.remove('arriba', 'abajo', 'centro');

  if (!el || !el.isConnected) {
    tour.foco.hidden = true;
    g.classList.add('centro');
    g.style.left = ''; g.style.top = '';
    return;
  }

  const r = el.getBoundingClientRect();
  const pad = 6;
  Object.assign(tour.foco.style, {
    left: `${r.left - pad}px`, top: `${r.top - pad}px`,
    width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`,
  });
  tour.foco.hidden = false;

  const gr = g.getBoundingClientRect();
  // Debajo del objetivo si cabe; si no, arriba; si tampoco, a un costado (menú lateral alto)
  let top;
  if (r.bottom + pad + 14 + gr.height < innerHeight - margen) { top = r.bottom + pad + 14; g.classList.add('abajo'); }
  else if (r.top - pad - 14 - gr.height > margen) { top = r.top - pad - 14 - gr.height; g.classList.add('arriba'); }
  else top = Math.max(margen, Math.min(r.top, innerHeight - gr.height - margen));

  let left;
  if (g.classList.contains('abajo') || g.classList.contains('arriba')) left = r.left + r.width / 2 - gr.width / 2;
  else left = r.right + pad + 14 + gr.width < innerWidth ? r.right + pad + 14 : r.left - pad - 14 - gr.width;
  left = Math.max(margen, Math.min(left, innerWidth - gr.width - margen));

  g.style.left = `${left}px`;
  g.style.top = `${top}px`;
  // Flecha apuntando al centro del objetivo
  g.style.setProperty('--flecha-x', `${Math.max(18, Math.min(gr.width - 18, r.left + r.width / 2 - left))}px`);
}
