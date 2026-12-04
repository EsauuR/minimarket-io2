/* ============================================================
   Panel de Ayuda: buscador, preguntas frecuentes, glosario,
   tutorial general, «Guíame» y prácticas
   ============================================================ */

// Cada pregunta: p (pregunta), r (respuesta en HTML), y opcionalmente
// ir (pantalla), guia (recorrido «Guíame») o practica ('venta' | 'pedido').
const PREGUNTAS = [
  {
    seccion: 'Inicio (Dashboard)', icono: 'layout-dashboard', vista: 'dashboard',
    preguntas: [
      { p: '¿Qué veo en el Inicio?', ir: '#/dashboard', guia: 'dashboard',
        r: 'El resumen del día: ventas y ganancia, qué productos pedir, cuántas cajas abrir, la semana y los más vendidos.' },
      { p: '¿Qué significa «Ganancia»?',
        r: 'Lo que cobraste menos lo que te costó la mercadería que vendiste. No descuenta sueldos, alquiler ni otros gastos.' },
      { p: '¿Qué es «Puedes ahorrar al año»?',
        r: 'Lo que ahorrarías si siempre pides la «cantidad ideal» de cada producto en lugar de pedir un mes de ventas cada vez.' },
    ],
  },
  {
    seccion: 'Inventario', icono: 'package', vista: 'inventarios',
    preguntas: [
      { p: '¿Cómo agrego un producto nuevo?', ir: '#/inventarios/productos', guia: 'inventarios',
        r: 'En Inventario presiona <strong>«Nuevo producto»</strong>, llena los datos (los «?» explican cada uno) y presiona «Crear producto».' },
      { p: '¿Qué significa «Pedir ya»?', ir: '#/inventarios/productos',
        r: 'Que el stock llegó al punto de pedido: si no pides ahora, te quedarás sin producto antes de que llegue el proveedor. «Pedir pronto» avisa que falta una semana o menos; «Agotado», que no queda nada.' },
      { p: '¿Qué son «Pedir cuando queden» y «Cantidad ideal a pedir»?',
        r: '«Pedir cuando queden» es el número de unidades en el que debes hacer el pedido. «Cantidad ideal» es cuánto pedir cada vez para gastar lo menos posible al año.' },
      { p: '¿Cómo cambio el precio o el stock de un producto?', ir: '#/inventarios/productos',
        r: 'En la tabla de Inventario toca el <strong>lápiz</strong> de ese producto, cambia el dato y presiona «Guardar cambios».' },
      { p: '¿Cómo elimino un producto?', ir: '#/inventarios/productos',
        r: 'Toca el <strong>basurero</strong> en su fila. Te pedimos confirmar porque también se borran sus ventas y pedidos.' },
    ],
  },
  {
    seccion: 'Decisiones de compra', icono: 'git-branch', vista: 'decisiones',
    preguntas: [
      { p: '¿Para qué sirve Decisiones de compra?', ir: '#/decisiones', guia: 'decisiones',
        r: 'Compara cantidades de pedido pequeñas, medias y grandes frente a escenarios de demanda baja, normal y alta, para orientar cuánto comprar.' },
      //{ p: '¿Es una matriz de costos?', ir: '#/decisiones',
      //  r: 'No. Es una <strong>matriz de resultados monetarios</strong>: calcula los ingresos de las unidades que se venderían y resta el costo de la compra nueva. No incluye almacenamiento, operación ni impuestos.' },
      { p: '¿Qué representan las filas y columnas?', ir: '#/decisiones',
        r: 'Cada fila es una alternativa de cantidad a pedir y cada columna un escenario de demanda. Cada celda muestra el resultado monetario estimado de esa combinación.' },
      { p: '¿Qué criterio de decisión debo elegir?', ir: '#/decisiones', guia: 'decisiones',
        r: '<strong>Maximax</strong> favorece el mejor caso; <strong>Wald/Maximin</strong>, el mejor peor caso; <strong>Laplace</strong> promedia escenarios por igual; <strong>Hurwicz</strong> pondera mejor y peor caso; <strong>Savage</strong> minimiza el arrepentimiento máximo; y <strong>VME</strong> pondera cada resultado por su probabilidad.' },
      { p: '¿Qué necesito para calcular el VME?', ir: '#/decisiones',
        r: 'Asignar una probabilidad a demanda baja, normal y alta. Las tres deben sumar exactamente <strong>100%</strong>; el sistema elige la cantidad con el mayor valor esperado.' },
      { p: '¿Qué muestra el modo académico de este módulo?', ir: '#/decisiones',
        r: 'Muestra los procedimientos y fórmulas de Maximax, Wald/Maximin, Laplace, Hurwicz, Savage y VME. La calculadora interactiva está en el modo simple.' },
    ],
  },
  {
    seccion: 'Pedidos', icono: 'truck', vista: 'pedidos',
    preguntas: [
      { p: '¿Cómo registro un pedido?', ir: '#/pedidos', practica: 'pedido',
        r: 'Presiona <strong>«Registrar pedido»</strong> en la alerta «Pedir ya» o <strong>«Nuevo pedido»</strong> en Pedidos. Te sugerimos la cantidad y la fecha de llegada; el proveedor es opcional.' },
      { p: '¿Cómo registro que llegó un pedido?', ir: '#/pedidos', guia: 'pedidos',
        r: 'En Pedidos, busca el pedido pendiente y presiona <strong>«Marcar recibido»</strong>. Al confirmar, la cantidad se suma sola a tu stock.' },
      { p: '¿Qué significa «En camino»?',
        r: 'Que ese producto tiene un pedido pendiente. Muestra la fecha en que esperas que llegue.' },
      { p: '¿Puedo cancelar un pedido?', ir: '#/pedidos',
        r: 'Sí, si todavía está pendiente: toca el basurero del pedido y confirma. Los pedidos ya recibidos no se pueden eliminar.' },
    ],
  },
  {
    seccion: 'Caja / Ventas', icono: 'shopping-cart', vista: 'caja',
    preguntas: [
      { p: '¿Cómo registro una venta?', ir: '#/caja/pos', practica: 'venta',
        r: 'En Caja, busca el producto, tócalo para agregarlo al carrito, ajusta la cantidad con − y + y presiona <strong>«Cobrar»</strong>. Verás el comprobante.' },
      { p: '¿Cómo cambio la cantidad o quito un producto del carrito?', ir: '#/caja/pos',
        r: 'Usa <strong>−</strong> y <strong>+</strong> o escribe el número. Para sacarlo, toca la <strong>X</strong>. «Vaciar» quita todo.' },
      { p: '¿Dónde veo el comprobante de una venta?', ir: '#/caja/historial',
        r: 'En «Ventas de hoy» o en «Historial», toca la venta y se abre su comprobante, que puedes imprimir.' },
      { p: '¿Qué hago si dice que no hay stock suficiente?',
        r: 'El sistema no deja vender más de lo que hay. Revisa el stock en Inventario; si llegó mercadería, márcala como recibida en Pedidos.' },
      { p: '¿Para qué sirven «Ventas al año» y «Clientes por hora»?', ir: '#/caja/demanda', guia: 'caja',
        r: '«Ventas al año» compara lo que vendes de verdad con lo anotado. «Clientes por hora» muestra a qué hora llega más gente.' },
    ],
  },
  {
    seccion: 'Atención en caja', icono: 'users', vista: 'colas',
    preguntas: [
      { p: '¿Cuántas cajas debo abrir?', ir: '#/colas', guia: 'colas',
        r: 'En Atención en caja elige la hora: verás las <strong>cajas recomendadas</strong> y una frase con la conclusión. Es la opción de menor costo entre sueldos y espera de los clientes.' },
      { p: '¿De dónde salen los «clientes por hora»?',
        r: 'De tus ventas de los últimos 30 días: cada venta (un carrito completo) cuenta como un cliente.' },
      { p: '¿Qué muestra la simulación?', ir: '#/colas',
        r: 'Clientes llegando al azar, haciendo fila y pasando a las cajas. Sirve para ver la fila «en vivo».' },
      { p: '¿Cómo cambio el sueldo del cajero o el tiempo de atención?', ir: '#/colas',
        r: 'Abre <strong>«Ajustes»</strong> debajo de la hora, cambia los datos y presiona «Guardar ajustes».' },
    ],
  },
  {
    seccion: 'General', icono: 'settings', vista: null,
    preguntas: [
      { p: '¿Para qué sirve el modo académico?',
        r: 'Muestra fórmulas y notación de Investigación Operativa. En Decisiones de compra presenta el procedimiento de cada criterio; la calculadora interactiva está en modo simple. En el resto de módulos, el <strong>modo simple</strong> prioriza frases claras y deja cálculos detallados en «Ver cálculo».' },
      { p: '¿Qué son los íconos «?»?',
        r: 'Pasa el cursor o tócalos: explican en una línea qué significa cada dato.' },
      { p: '¿Cómo vuelvo a ver el tutorial?',
        r: 'Con <strong>«Ver tutorial general»</strong> en este panel, o con «Ver tutorial» en tu menú de usuario. En cada pantalla, <strong>«Guíame»</strong> explica esa pantalla.' },
    ],
  },
];

const GLOSARIO_AYUDA = [
  ['Stock', 'Unidades que tienes ahora en el local.'],
  ['Matriz de resultados monetarios', 'Tabla que compara el resultado estimado de cada cantidad de pedido frente a varios escenarios de demanda. No es una matriz de costos.'],
  ['Resultado monetario de una alternativa', 'Ingresos por las unidades que se venderían menos el costo de la compra nueva; no incluye gastos de operación, impuestos ni almacenamiento.'],
  ['VME (valor monetario esperado)', 'Promedio ponderado de los resultados monetarios por la probabilidad de cada escenario; las probabilidades deben sumar 100%.'],
  ['Punto de reorden (Pedir cuando queden, R)', 'Cuando el stock llegue a este número, haz el pedido para no quedarte sin producto mientras llega.'],
  ['Cantidad ideal a pedir (Q*, EOQ)', 'Cuánto pedir cada vez para gastar lo menos posible al año entre hacer pedidos y guardar mercadería.'],
  ['Cada cuántos días pedir (T)', 'Tiempo entre un pedido y el siguiente si pides siempre la cantidad ideal.'],
  ['Gasto anual estimado (CT)', 'Lo que te cuesta al año comprar el producto, hacer los pedidos y tenerlo guardado.'],
  ['Pedir ya / Pedir pronto', '«Pedir ya»: llegaste al punto de reorden. «Pedir pronto»: llegarás en una semana o menos.'],
  ['Pedido pendiente / recibido', 'Pendiente: lo pediste y aún no llega («En camino»). Recibido: llegó y se sumó al stock.'],
  ['Precio de venta', 'Lo que cobras al cliente por unidad. Debe ser mayor que el precio de compra.'],
  ['Ganancia', 'Lo cobrado menos el costo de la mercadería vendida.'],
  ['Clientes por hora (λ)', 'Cuántos clientes llegan en promedio a una hora; cada venta cuenta como un cliente.'],
  ['Tiempo de espera (Wq)', 'Cuánto espera un cliente en la fila antes de que empiecen a atenderlo.'],
  ['Personas en fila (Lq)', 'Cuántos clientes hay esperando en promedio, sin contar a los que están pagando.'],
  ['Cajas recomendadas', 'Las cajas abiertas que dan el menor costo, sumando sueldos y el costo de hacer esperar.'],
  ['Costo por hora', 'Sueldo de los cajeros más lo que pierdes por tener clientes esperando.'],
  ['Modo simple / académico', 'Simple: frases claras. Académico: fórmulas y notación de Investigación Operativa.'],
];

const normalizarTexto = (t) => String(t).toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '');
const sinEtiquetas = (h) => h.replace(/<[^>]+>/g, '');

let $panelAyuda = null;
let ultimoFocoAyuda = null;

function abrirPanelAyuda() {
  if ($panelAyuda) return;
  ultimoFocoAyuda = document.activeElement;
  alternarMenuUsuario(false);
  cerrarMenu();
  const vista = vistaActual();
  const nombreVista = { dashboard: S('el Inicio', 'el Dashboard'), inventarios: 'Inventario', decisiones: 'Decisiones de compra', pedidos: 'Pedidos', caja: 'Caja / Ventas', colas: S('Atención en caja', 'Colas'), acerca: 'Acerca del proyecto' }[vista] || 'esta pantalla';

  $panelAyuda = document.createElement('div');
  $panelAyuda.className = 'ayuda-capa';
  $panelAyuda.innerHTML = `
    <div class="ayuda-fondo" data-cerrar-ayuda></div>
    <aside class="panel-ayuda" role="dialog" aria-modal="true" aria-labelledby="ayudaTitulo">
      <header class="panel-ayuda-cabecera">
        <h2 id="ayudaTitulo">${ico('circle-help')} Ayuda</h2>
        <button type="button" class="btn-icono" data-cerrar-ayuda aria-label="Cerrar ayuda">${ico('x')}</button>
      </header>
      <div class="panel-ayuda-cuerpo">
        <label class="buscador">
          ${ico('search')}
          <input id="ayudaBuscar" type="search" placeholder="Busca tu pregunta… (ej.: venta, pedido, stock)" autocomplete="off" aria-label="Buscar en la ayuda" />
        </label>

        <div class="ayuda-acciones">
          <button type="button" class="btn btn-primario" data-ayuda="guia">${ico('compass')} Guíame en ${esc(nombreVista)}</button>
          <button type="button" class="btn" data-ayuda="tour">${ico('play-circle')} Ver tutorial general</button>
        </div>

        <section class="ayuda-practicas">
          <h3>${ico('graduation-cap')} Aprende haciendo</h3>
          <p>Te guiamos mientras lo haces tú. Es una práctica: no se guarda nada.</p>
          <div class="ayuda-practicas-botones">
            <button type="button" class="btn" data-practica="venta">${ico('shopping-cart')} Practicar: registrar una venta</button>
            <button type="button" class="btn" data-practica="pedido">${ico('truck')} Practicar: registrar un pedido</button>
          </div>
        </section>

        <div id="ayudaResultados"></div>
      </div>
    </aside>`;
  document.body.appendChild($panelAyuda);
  document.body.classList.add('sin-scroll');
  requestAnimationFrame(() => $panelAyuda?.classList.add('abierta'));

  $panelAyuda.querySelectorAll('[data-cerrar-ayuda]').forEach((b) => b.addEventListener('click', cerrarPanelAyuda));
  $panelAyuda.querySelector('[data-ayuda=guia]').addEventListener('click', () => { cerrarPanelAyuda(); iniciarGuia(vista); });
  $panelAyuda.querySelector('[data-ayuda=tour]').addEventListener('click', () => { cerrarPanelAyuda(); iniciarTour(); });
  $panelAyuda.querySelectorAll('[data-practica]').forEach((b) => b.addEventListener('click', () => { cerrarPanelAyuda(); iniciarPractica(b.dataset.practica); }));
  const $buscar = $panelAyuda.querySelector('#ayudaBuscar');
  $buscar.addEventListener('input', () => renderResultadosAyuda($buscar.value, vista));
  $panelAyuda.addEventListener('keydown', atraparFocoAyuda);
  renderResultadosAyuda('', vista);
  setTimeout(() => $buscar.focus(), 60);
}

function cerrarPanelAyuda() {
  if (!$panelAyuda) return;
  const p = $panelAyuda;
  $panelAyuda = null;
  p.classList.remove('abierta');
  document.body.classList.remove('sin-scroll');
  setTimeout(() => p.remove(), 220);
  ultimoFocoAyuda?.focus?.({ preventScroll: true });
}

/** Mantiene el foco del teclado dentro del panel; Escape lo cierra. */
function atraparFocoAyuda(e) {
  if (e.key === 'Escape') { e.stopPropagation(); cerrarPanelAyuda(); return; }
  if (e.key !== 'Tab') return;
  const f = [...$panelAyuda.querySelectorAll('button, input, summary, a[href]')].filter((x) => x.offsetParent !== null);
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
  else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
}

function renderResultadosAyuda(consulta, vista) {
  const cont = document.getElementById('ayudaResultados');
  if (!cont) return;
  const q = normalizarTexto(consulta.trim());
  const palabras = q.split(/\s+/).filter(Boolean);
  const coincide = (t) => palabras.every((w) => normalizarTexto(sinEtiquetas(t)).includes(w));

  // Sin búsqueda: la sección de la pantalla actual va primero
  const grupos = [...PREGUNTAS].sort((a, b) => (b.vista === vista) - (a.vista === vista))
    .map((g) => ({ ...g, preguntas: g.preguntas.filter((x) => !q || coincide(`${x.p} ${x.r} ${g.seccion}`)) }))
    .filter((g) => g.preguntas.length);
  const glosario = GLOSARIO_AYUDA.filter(([t, d]) => !q || coincide(`${t} ${d}`));
  const total = grupos.reduce((s, g) => s + g.preguntas.length, 0) + glosario.length;

  cont.innerHTML = `
    ${q ? `<p class="ayuda-conteo">${total ? `${total} resultado${total === 1 ? '' : 's'} para «${esc(consulta.trim())}»` : ''}</p>` : ''}
    ${!total ? estadoVacio({ icono: 'search-x', titulo: 'No encontramos esa pregunta',
      texto: 'Prueba con otras palabras, como «venta», «pedido», «stock» o «cajas». También puedes usar «Guíame» en cada pantalla.' }) : ''}
    ${grupos.map((g) => `
      <section class="ayuda-grupo">
        <h3>${ico(g.icono)} ${g.seccion}</h3>
        ${g.preguntas.map((x) => `
          <details class="ayuda-pregunta" ${q && total <= 4 ? 'open' : ''}>
            <summary>${x.p}</summary>
            <div class="ayuda-respuesta">
              <p>${x.r}</p>
              ${x.ir || x.guia || x.practica ? `<div class="ayuda-links">
                ${x.ir ? `<button type="button" class="btn btn-chico" data-ir="${x.ir}">${ico('arrow-right')} Llévame</button>` : ''}
                ${x.guia ? `<button type="button" class="btn btn-chico" data-guia="${x.guia}">${ico('compass')} Guíame</button>` : ''}
                ${x.practica ? `<button type="button" class="btn btn-chico btn-primario" data-practica-link="${x.practica}">${ico('graduation-cap')} Practicar</button>` : ''}
              </div>` : ''}
            </div>
          </details>`).join('')}
      </section>`).join('')}
    ${glosario.length ? `
      <section class="ayuda-grupo">
        <h3>${ico('book-open')} Glosario</h3>
        <dl class="ayuda-glosario">
          ${glosario.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}
        </dl>
      </section>` : ''}`;

  cont.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => { cerrarPanelAyuda(); location.hash = b.dataset.ir; }));
  cont.querySelectorAll('[data-guia]').forEach((b) => b.addEventListener('click', () => { cerrarPanelAyuda(); iniciarGuia(b.dataset.guia); }));
  cont.querySelectorAll('[data-practica-link]').forEach((b) => b.addEventListener('click', () => { cerrarPanelAyuda(); iniciarPractica(b.dataset.practicaLink); }));
}
