/* ============================================================
   Motor de recorridos guiados (globos paso a paso)
   Lo usan: el tour de bienvenida, los «Guíame» de cada pantalla (guias.js)
   y las prácticas de «aprender haciendo».

   Cada paso:
     objetivo   selector, lista de selectores o función que devuelve el elemento a resaltar
                (sin objetivo, el globo se muestra centrado)
     titulo, texto (texto puede ser una función, p. ej. para cambiar según el modo)
     icono      ícono Lucide
     antes      función (async) que prepara el paso (cambiar de pestaña, abrir algo…)
     esperar    función que devuelve true cuando el usuario hizo la acción (práctica)
     pista      qué debe hacer el usuario en un paso con «esperar»
     diferido   el elemento aparece más tarde (p. ej. dentro de un modal): no se descarta al inicio
     enfocar    da el foco al elemento (útil en un buscador)
   Si un elemento no está visible (otro modo, celular, lista vacía), ese paso se salta.
   ============================================================ */

const rec = { pasos: [], i: 0, raiz: null, foco: null, globo: null, el: null, op: {}, timer: null, avanzando: false, vista: null, navegando: false };

const esperaMs = (ms) => new Promise((r) => setTimeout(r, ms));
const valorDe = (x) => (typeof x === 'function' ? x() : x);
const baseRuta = (h) => (h || '').replace('#/', '').split(/[/?]/)[0] || 'dashboard';

function elementoVisible(el) {
  if (!el || !el.isConnected || el.closest('[hidden]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || r.right <= 0 || r.left >= innerWidth) return false;
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden';
}

/**
 * Elemento que existe pero quedó fuera de vista dentro de una zona con scroll horizontal
 * (una tabla ancha o la barra de pestañas en el celular): se puede mostrar desplazando esa zona.
 */
function revelable(el) {
  if (!el || !el.isConnected || el.closest('[hidden]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || getComputedStyle(el).display === 'none') return false;
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const ox = getComputedStyle(a).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && a.scrollWidth > a.clientWidth) return true;
  }
  return false;
}

function candidatos(objetivo) {
  if (!objetivo) return [];
  if (typeof objetivo === 'function') return [objetivo()].filter(Boolean);
  return [].concat(objetivo).map((sel) => [...document.querySelectorAll(sel)]);
}

/** Primer elemento visible para el objetivo del paso (o null). Con revelar, desplaza zonas con scroll horizontal. */
function resolverObjetivo(objetivo, revelar = false) {
  for (const grupo of candidatos(objetivo)) {
    for (const el of [].concat(grupo)) if (elementoVisible(el)) return el;
    if (revelar) {
      const oculto = [].concat(grupo).find(revelable);
      if (oculto) {
        oculto.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'instant' });
        if (elementoVisible(oculto)) return oculto;
      }
    }
  }
  return null;
}

const existeObjetivo = (objetivo) => candidatos(objetivo).some((g) => [].concat(g).some((el) => elementoVisible(el) || revelable(el)));

/** Navega a una pantalla y espera a que termine de cargar. */
async function irARuta(hash) {
  const actual = location.hash || '#/dashboard';
  if (!hash || actual === hash) return;
  if (!hash.slice(2).includes('/') && baseRuta(actual) === baseRuta(hash)) return; // ya está en esa pantalla
  await new Promise((resolve) => {
    const listo = () => { window.removeEventListener('vistalista', listo); resolve(); };
    window.addEventListener('vistalista', listo);
    location.hash = hash;
    setTimeout(listo, 6000); // por si la vista no termina de cargar
  });
}

/** Inicia un recorrido. op: { ruta, preparar, practica, alCerrar(completo), mensajeFinal, nombre } */
async function iniciarRecorrido(pasos, op = {}) {
  cerrarRecorrido();
  if (typeof cerrarPanelAyuda === 'function') cerrarPanelAyuda();
  cerrarModal();
  cerrarMenu();
  if (op.ruta) await irARuta(op.ruta);
  if (op.preparar) await op.preparar();
  await esperaMs(200);

  // Se descartan desde el inicio los pasos cuyo elemento no existe (así «Paso 2 de 6» es exacto)
  const lista = pasos.filter((p) => !p.objetivo || p.diferido || p.antes || existeObjetivo(p.objetivo));
  if (!lista.length) { toast('No hay nada que mostrar en esta pantalla todavía', 'info'); return; }

  rec.pasos = lista;
  rec.op = op;
  rec.vista = vistaActual();
  modoPractica.activo = !!op.practica;
  modoPractica.eventos.clear();

  rec.raiz = document.createElement('div');
  rec.raiz.className = 'tour';
  rec.raiz.innerHTML = `
    <div class="tour-bloqueo"></div>
    <div class="tour-foco" hidden></div>
    <div class="tour-globo" role="dialog" aria-modal="false" aria-live="polite" aria-labelledby="tourTitulo"></div>`;
  document.body.appendChild(rec.raiz);
  rec.foco = rec.raiz.querySelector('.tour-foco');
  rec.globo = rec.raiz.querySelector('.tour-globo');
  window.addEventListener('resize', posicionarRecorrido);
  window.addEventListener('scroll', posicionarRecorrido, true);
  window.addEventListener('vistalista', vigilarVista);
  document.addEventListener('keydown', teclaRecorrido);
  rec.timer = setInterval(tickRecorrido, 250);
  mostrarPaso(0, 1);
}

function cerrarRecorrido(completo = false) {
  if (!rec.raiz) return;
  rec.raiz.remove();
  rec.raiz = null;
  rec.el = null;
  clearInterval(rec.timer);
  window.removeEventListener('resize', posicionarRecorrido);
  window.removeEventListener('scroll', posicionarRecorrido, true);
  window.removeEventListener('vistalista', vigilarVista);
  document.removeEventListener('keydown', teclaRecorrido);
  modoPractica.activo = false;
  const op = rec.op;
  rec.op = {};
  op.alCerrar?.(completo);
  if (completo && op.mensajeFinal) toast(op.mensajeFinal, 'info');
}

/** Si el usuario se va a otra pantalla en medio del recorrido, este se cierra. */
function vigilarVista() {
  if (rec.raiz && !rec.navegando && vistaActual() !== rec.vista) cerrarRecorrido();
}

function teclaRecorrido(e) {
  if (e.key === 'Escape' && !document.querySelector('.modal-fondo')) return cerrarRecorrido();
  if (e.target.closest?.('input, select, textarea')) return; // no interferir mientras se escribe
  const p = rec.pasos[rec.i];
  if (e.key === 'ArrowRight' && !p?.esperar) mostrarPaso(rec.i + 1, 1);
  else if (e.key === 'ArrowLeft' && rec.i > 0) mostrarPaso(rec.i - 1, -1);
}

/** En los pasos de práctica, avanza solo cuando el usuario hizo la acción. */
function tickRecorrido() {
  if (!rec.raiz) return;
  const p = rec.pasos[rec.i];
  if (p?.esperar && !rec.avanzando) {
    let hecho = false;
    try { hecho = !!p.esperar(); } catch { /* aún no */ }
    if (hecho) {
      rec.avanzando = true;
      rec.globo.querySelector('.tour-hazlo')?.classList.add('hecho');
      const icono = rec.globo.querySelector('.tour-hazlo-ico');
      if (icono) icono.innerHTML = ico('check');
      setTimeout(() => { rec.avanzando = false; if (rec.raiz && rec.pasos[rec.i] === p) mostrarPaso(rec.i + 1, 1); }, 700);
    }
  }
  posicionarRecorrido();
}

async function mostrarPaso(n, dir = 1) {
  if (!rec.raiz) return;
  if (n >= rec.pasos.length) return cerrarRecorrido(true);
  if (n < 0) n = 0;
  const p = rec.pasos[n];
  rec.i = n;

  if (p.antes) {
    rec.navegando = true;
    try { await p.antes(); } catch (err) { console.error(err); }
    rec.navegando = false;
    rec.vista = vistaActual();
    await esperaMs(150);
    if (!rec.raiz || rec.i !== n) return;
  }

  let el = resolverObjetivo(p.objetivo, true);
  // Elementos que tardan en aparecer (modales, listas que cargan)
  for (let k = 0; p.objetivo && !el && (p.diferido || p.antes) && k < 12; k++) {
    await esperaMs(250);
    if (!rec.raiz || rec.i !== n) return;
    el = resolverObjetivo(p.objetivo, true);
  }
  if (p.objetivo && !el) {
    // No está visible en este modo o en esta pantalla: se salta
    const sig = n + dir < 0 ? n + 1 : n + dir;
    return mostrarPaso(sig, n + dir < 0 ? 1 : dir);
  }

  rec.el = el;
  if (el) llevarALaVista(el);
  if (p.enfocar && el) setTimeout(() => (el.matches('input, select') ? el : el.querySelector('input, select'))?.focus({ preventScroll: true }), 50);

  const total = rec.pasos.length;
  const ultimo = n === total - 1;
  const interactivo = !!p.esperar;
  rec.raiz.classList.toggle('interactivo', interactivo);

  rec.globo.innerHTML = `
    <div class="tour-cabecera">
      <span class="tour-icono">${ico(p.icono || 'info')}</span>
      <span class="tour-contador">Paso ${n + 1} de ${total}</span>
      <button type="button" class="btn-icono" data-tour="cerrar" aria-label="Salir del recorrido">${ico('x')}</button>
    </div>
    <h3 id="tourTitulo">${valorDe(p.titulo)}</h3>
    <p>${valorDe(p.texto)}</p>
    ${interactivo ? `<div class="tour-hazlo"><span class="tour-hazlo-ico">${ico('pointer')}</span><span><strong>Hazlo tú:</strong> ${valorDe(p.pista)}</span></div>` : ''}
    <div class="tour-puntos" aria-hidden="true">${rec.pasos.map((_, i) => `<i class="${i === n ? 'activo' : i < n ? 'visto' : ''}"></i>`).join('')}</div>
    <div class="tour-acciones">
      <button type="button" class="btn btn-fantasma" data-tour="cerrar">Salir</button>
      <span></span>
      ${n > 0 ? `<button type="button" class="btn" data-tour="atras">${ico('arrow-left')} Anterior</button>` : ''}
      ${interactivo
        ? '<button type="button" class="btn btn-fantasma tour-omitir" data-tour="sig">Omitir</button>'
        : `<button type="button" class="btn btn-primario" data-tour="sig">${ultimo ? `${ico('check')} Terminar` : `Siguiente ${ico('arrow-right')}`}</button>`}
    </div>`;
  rec.globo.querySelectorAll('[data-tour]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.tour;
    if (a === 'cerrar') cerrarRecorrido();
    else if (a === 'atras') mostrarPaso(rec.i - 1, -1);
    else mostrarPaso(rec.i + 1, 1);
  }));
  rec.globo.classList.remove('entrar');
  void rec.globo.offsetWidth;
  rec.globo.classList.add('entrar');
  posicionarRecorrido();
  if (!interactivo || !p.enfocar) rec.globo.querySelector('.btn-primario, [data-tour=sig]')?.focus({ preventScroll: true });
}

/** Desplaza la página para que el elemento quede visible (debajo de la barra superior). */
function llevarALaVista(el) {
  const movil = innerWidth < 640;
  const alto = el.getBoundingClientRect().height;
  el.scrollIntoView({ block: movil || alto > innerHeight * 0.55 ? 'start' : 'center', behavior: 'instant' });
  const r = el.getBoundingClientRect();
  const margenArriba = 80;
  if (r.top < margenArriba) window.scrollBy(0, r.top - margenArriba);
}

function posicionarRecorrido() {
  if (!rec.raiz) return;
  const p = rec.pasos[rec.i];
  const g = rec.globo;
  // Si la vista se volvió a dibujar, se busca de nuevo el elemento
  if (p?.objetivo && !elementoVisible(rec.el)) rec.el = resolverObjetivo(p.objetivo);
  const el = rec.el;
  g.classList.remove('arriba', 'abajo', 'centro', 'dock-arriba', 'dock-abajo');
  g.style.left = ''; g.style.top = ''; g.style.bottom = '';

  if (!el) {
    rec.foco.hidden = true;
    g.classList.add('centro');
    return;
  }

  const r = el.getBoundingClientRect();
  const pad = 6;
  const top = Math.max(r.top - pad, 4);
  const bottom = Math.min(r.bottom + pad, innerHeight - 4);
  Object.assign(rec.foco.style, {
    left: `${Math.max(r.left - pad, 4)}px`, top: `${top}px`,
    width: `${Math.min(r.width + pad * 2, innerWidth - 8)}px`, height: `${Math.max(bottom - top, 0)}px`,
  });
  rec.foco.hidden = false;

  const margen = 12;
  // Celular: el globo se acopla abajo (o arriba si el elemento está en la mitad inferior)
  if (innerWidth < 640) {
    g.classList.add((r.top + r.bottom) / 2 > innerHeight * 0.55 ? 'dock-arriba' : 'dock-abajo');
    return;
  }

  const gr = g.getBoundingClientRect();
  let y;
  if (r.bottom + pad + 14 + gr.height < innerHeight - margen) { y = r.bottom + pad + 14; g.classList.add('abajo'); }
  else if (r.top - pad - 14 - gr.height > margen) { y = r.top - pad - 14 - gr.height; g.classList.add('arriba'); }
  else y = Math.max(margen, Math.min(r.top, innerHeight - gr.height - margen));

  let x;
  if (g.classList.contains('abajo') || g.classList.contains('arriba')) x = r.left + r.width / 2 - gr.width / 2;
  else x = r.right + pad + 14 + gr.width < innerWidth ? r.right + pad + 14 : r.left - pad - 14 - gr.width;
  x = Math.max(margen, Math.min(x, innerWidth - gr.width - margen));

  g.style.left = `${x}px`;
  g.style.top = `${y}px`;
  g.style.setProperty('--flecha-x', `${Math.max(18, Math.min(gr.width - 18, r.left + r.width / 2 - x))}px`);
}

/* ============================================================
   Tour de bienvenida (primera vez y desde Ayuda / menú de usuario)
   ============================================================ */

const PASOS_TOUR = [
  {
    titulo: '¡Bienvenido!',
    texto: 'Este sistema te dice qué productos pedir, cuánto pedir y cuántas cajas abrir, usando tus propias ventas. Te mostramos lo principal en pocos pasos.',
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
    objetivo: '#btnGuiame',
    titulo: 'Guíame',
    texto: 'En cada pantalla, este botón te muestra paso a paso qué es cada cosa y qué hacer.',
    icono: 'compass',
  },
  {
    objetivo: '#btnAyuda',
    titulo: '¿Tienes dudas?',
    texto: 'En «Ayuda» encuentras preguntas frecuentes, un glosario y prácticas para aprender haciendo. Los íconos «?» explican cada dato.',
    icono: 'circle-help',
  },
];

function tourVisto() {
  try { return localStorage.getItem('tourVisto') === '1'; } catch { return true; }
}
function marcarTourVisto() {
  try { localStorage.setItem('tourVisto', '1'); } catch { /* almacenamiento no disponible */ }
}

/** Tour de bienvenida: empieza en el Inicio, donde están los elementos que señala. */
function iniciarTour() {
  return iniciarRecorrido(PASOS_TOUR, {
    nombre: 'bienvenida',
    ruta: '#/dashboard',
    alCerrar: marcarTourVisto,
    mensajeFinal: '¡Listo! Toca «Guíame» en cualquier pantalla o «Ayuda» cuando lo necesites',
  });
}

const cerrarTour = cerrarRecorrido;
