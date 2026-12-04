/* ============================================================
   «Guíame»: recorrido de cada pantalla + prácticas de «aprender haciendo»
   Usa el motor de tour.js. Los pasos cuyo elemento no está visible
   (otro modo, celular, lista vacía) se saltan solos.
   ============================================================ */

/** Click en una pestaña y espera a que se dibuje. */
async function abrirPestana(selector) {
  const b = document.querySelector(selector);
  if (b && !b.classList.contains('activo')) { b.click(); await esperaMs(700); }
}

const GUIAS = {
  /* ---------- Inicio / Dashboard ---------- */
  dashboard: {
    ruta: '#/dashboard',
    pasos: [
      { titulo: () => S('Tu inicio', 'Dashboard'), icono: 'layout-dashboard',
        texto: 'Aquí ves el resumen del día. Te mostramos qué significa cada tarjeta y a dónde lleva cada botón.' },
      { objetivo: '.grid-kpi > .kpi:nth-child(1)', icono: 'receipt', titulo: 'Ventas de hoy',
        texto: 'Lo que cobraste hoy, cuántos clientes atendiste y cuántas unidades vendiste.' },
      { objetivo: '.grid-kpi > .kpi:nth-child(2)', icono: 'trending-up', titulo: 'Ganancia de hoy',
        texto: 'Lo que cobraste menos lo que te costó esa mercadería. No descuenta sueldos ni alquiler.' },
      { objetivo: '.grid-kpi > .kpi:nth-child(3)', icono: 'calendar-days', titulo: 'Últimos 7 días',
        texto: 'Ventas y (en la tarjeta de al lado) ganancia de la última semana, para comparar con hoy.' },
      { objetivo: '.grid-kpi > .kpi:nth-child(5)', icono: 'piggy-bank', titulo: () => S('Puedes ahorrar al año', 'Ahorro anual con EOQ'),
        texto: () => S('Lo que ahorrarías al año si siempre pides la «cantidad ideal» de cada producto.',
          'Diferencia de costo total anual entre la política actual (Q = d/12) y la política EOQ (Q* = √(2dK/h)).') },
      { objetivo: '.grid-kpi > .kpi:nth-child(6)', icono: 'package-search', titulo: 'Productos por agotarse',
        texto: () => S('Cuántos productos llegaron al punto en que debes pedir.', 'Productos con stock ≤ punto de reorden R.') },
      { objetivo: '#cardReponer', icono: 'list-checks', titulo: 'Qué pedir hoy',
        texto: 'La lista de productos por agotarse, del más urgente al menos urgente, con cuántas unidades pedir.' },
      { objetivo: ['#cardReponer [data-pedido]', '#cardReponer .badge-camino'], icono: 'truck', titulo: 'Registrar pedido',
        texto: 'Anota el pedido al proveedor. Si ya pediste, verás «En camino» con la fecha de llegada.' },
      { objetivo: '#cardReponer a[href^="#/inventarios"]', icono: 'package', titulo: 'Ver inventario',
        texto: 'Te lleva a la lista completa de productos.' },
      { objetivo: '#cardColas', icono: 'users', titulo: 'Atención en caja',
        texto: () => S('A qué hora llegan más clientes, cuánto esperan y cuántas cajas te conviene abrir.',
          'Hora pico, λ, número óptimo de cajas y Wq calculados con las ventas.') },
      { objetivo: '#cardColas a.btn', icono: 'arrow-right', titulo: () => S('Ver detalle', 'Analizar en Colas'),
        texto: 'Abre «Atención en caja» con esa hora ya elegida.' },
      { objetivo: '#cardVentasSemana', icono: 'line-chart', titulo: 'Gráfico de la semana',
        texto: 'Clientes, total vendido y ganancia de cada día. Pasa el cursor sobre un punto para ver el número.' },
      { objetivo: '#cardTop5', icono: 'trophy', titulo: 'Los más vendidos',
        texto: 'Los 5 productos que más se vendieron en los últimos 30 días.' },
      { objetivo: '#cardAhorro', icono: 'piggy-bank', titulo: () => S('¿Cuánto ahorras?', 'EOQ vs. política actual'),
        texto: () => S('Compara cómo pides hoy con la cantidad ideal. Toca «Ver cálculo» para ver la fórmula.',
          'Tabla de costos de compra, pedido y mantenimiento de ambas políticas, con la fórmula de CT(Q).') },
    ],
  },

  /* ---------- Inventario ---------- */
  inventarios: {
    ruta: '#/inventarios/productos',
    pasos: [
      { titulo: () => S('Tu inventario', 'Inventarios'), icono: 'package',
        texto: 'Aquí están todos tus productos, cuándo pedir y cuánto pedir de cada uno.' },
      { objetivo: '#invPanel > .aviso', icono: 'alert-triangle', titulo: 'Productos por agotarse',
        texto: 'Esta alerta aparece cuando un producto llegó al punto de pedido. Desde aquí mismo puedes registrar el pedido.' },
      { objetivo: '#invPanel table', icono: 'table', titulo: 'Tabla de productos',
        texto: () => S('Stock, cuándo pedir, la cantidad ideal, cada cuántos días pedir y el gasto anual. Los «?» explican cada columna.',
          'Stock, punto de reorden R, Q*, N, T y costo total anual CT de cada producto (modelo EOQ básico).') },
      { objetivo: ['#invPanel tbody .badge-peligro', '#invPanel tbody .badge'], icono: 'tag', titulo: 'Etiquetas de estado',
        texto: () => S('<strong>Bien</strong>: hay de sobra · <strong>Pedir pronto</strong>: en una semana toca pedir · <strong>Pedir ya</strong>: llegaste al punto de pedido · <strong>Agotado</strong>: no queda nada. «En camino» indica un pedido pendiente.',
          '<strong>OK</strong>: stock > R · <strong>PEDIR YA</strong>: stock ≤ R. «En camino» indica un pedido pendiente.') },
      { objetivo: '#invPanel tbody tr:first-child td.acciones', icono: 'mouse-pointer-click', titulo: 'Acciones',
        texto: () => S('Camión: registrar pedido · Lápiz: editar (precio, stock, etc.) · Basurero: eliminar (te pide confirmar).',
          'Lápiz: editar · Basurero: eliminar (te pide confirmar).') },
      { objetivo: '#btnNuevo', icono: 'plus', titulo: 'Nuevo producto',
        texto: 'Agrega un producto: nombre, stock, precio de compra, precio de venta, costo de pedir, días de entrega y ventas al año.' },
      { objetivo: ['#invPanel tbody tr.seleccionada', '#invPanel tbody tr'], icono: 'pointer', titulo: 'Ver el análisis de un producto',
        texto: 'Toca cualquier fila y abajo aparece su análisis completo.' },
      { objetivo: '#detalle > .card', icono: 'search', titulo: 'Análisis del producto',
        texto: () => S('Te dice en una frase qué hacer, y en tarjetas: cuándo pedir, cuánto, cada cuántos días y el gasto anual. «Ver cálculo» muestra la fórmula.',
          'Parámetros d, K, c, i, L y los resultados h, Q*, N, T y R con su fórmula sustituida, el costo total y la curva de costos.') },
      { objetivo: ['[data-tab=calculadora]', '.nota-modo'], icono: 'calculator', titulo: 'Calculadora',
        texto: () => S('Las calculadoras avanzadas (faltantes, producción gradual y descuentos por cantidad) están en el modo académico.',
          'Calculadora de modelos: EOQ con faltantes planeados, con producción gradual y con descuentos por cantidad.') },
    ],
  },

  /* ---------- Decisiones de compra ---------- */
  decisiones: {
    ruta: '#/decisiones',
    pasos: [
      { titulo: 'Decisiones de compra', icono: 'git-branch',
        texto: 'Compara cantidades de pedido frente a escenarios de demanda. La matriz muestra beneficios estimados, no una matriz de costos.' },
      { objetivo: '.decision-explicacion-matriz', icono: 'info', titulo: 'Qué significan los importes',
        texto: 'Cada celda se calcula con el precio de venta, costo y stock del producto. Puedes editar las demandas y cantidades; los importes se actualizan automáticamente.' },
      { objetivo: '#formDecisiones', icono: 'sliders-horizontal', titulo: 'Configurar la comparación',
        texto: 'Elige producto, período, criterio, demandas y cantidades de pedido. La matriz se estima antes de calcular la recomendación.' },
      { objetivo: '.tabla-decisiones', icono: 'table', titulo: 'Matriz de resultados',
        texto: 'Las filas son las alternativas de pedido y las columnas los escenarios de demanda. En modo académico, al calcular se añade una columna con la regla aplicada a cada fila.' },
      { objetivo: '#coeficienteHurwicz', icono: 'sliders-horizontal', titulo: 'Hurwicz',
        texto: 'Ajusta α entre 0 y 1 para ponderar el peor y el mejor resultado.' },
      { objetivo: '#probabilidadesVme', icono: 'percent', titulo: 'Probabilidades del VME',
        texto: 'Define la probabilidad de cada demanda. Deben sumar 100%; se recomienda la alternativa con mayor resultado monetario esperado.' },
      { objetivo: '#btnCalcularDecisiones', icono: 'calculator', titulo: 'Calcular el criterio',
        texto: 'Pulsa para obtener la alternativa recomendada; en modo académico se muestra el procedimiento con estos mismos resultados.' },
      { objetivo: ['.decision-academico-procedimiento', '#conclusionDecisiones'], diferido: true, icono: 'list-checks', titulo: 'Procedimiento y decisión',
        texto: 'Revisa el cálculo de cada alternativa y la cantidad recomendada según el criterio seleccionado.' },
      { objetivo: '#conclusionDecisiones', icono: 'lightbulb', titulo: 'Recomendación',
        texto: 'La conclusión muestra la cantidad recomendada y el valor que obtuvo con el criterio elegido.' },
    ],
  },

  /* ---------- Pedidos ---------- */
  pedidos: {
    ruta: '#/pedidos',
    preparar: async () => { if (ped.filtro !== 'pendiente') { ped.filtro = 'pendiente'; await navegar(); } },
    pasos: [
      { titulo: 'Pedidos a proveedores', icono: 'truck',
        texto: 'Aquí anotas lo que pediste y marcas cuando llega. Al recibirlo, el stock sube solo.' },
      { objetivo: '.grid-kpi', icono: 'gauge', titulo: 'Resumen',
        texto: 'Cuántos pedidos esperas, cuáles llegan hoy o están atrasados, y qué productos se agotan sin pedido.' },
      { objetivo: '#contenido > .aviso', icono: 'alert-triangle', titulo: 'Falta pedir',
        texto: 'Productos que se están agotando y todavía no tienen pedido. Toca el botón para registrarlo.' },
      { objetivo: '#btnNuevoPedido', icono: 'plus', titulo: 'Crear un pedido',
        texto: 'Elige el producto; te sugerimos la cantidad ideal y la fecha de llegada (hoy + días de entrega). El proveedor es opcional.' },
      { objetivo: '.segmentado-filtro', icono: 'list', titulo: 'Estados',
        texto: '<strong>Pendiente</strong>: pediste y aún no llega. <strong>Recibido</strong>: ya llegó y se sumó al stock. Filtra para ver cada grupo.' },
      { objetivo: '.pedidos-lista .pedido', icono: 'package', titulo: 'Cada pedido',
        texto: 'Producto, cantidad, proveedor, fecha del pedido, cuándo llega y cuánto cuesta aproximadamente.' },
      { objetivo: '[data-recibir]', icono: 'package-check', titulo: 'Marcar como recibido',
        texto: 'Cuando llegue la mercadería, presiona aquí y confirma. Verás cómo cambia el stock, por ejemplo 22 → 381 unidades.' },
      { objetivo: '[data-borrar]', icono: 'trash-2', titulo: 'Eliminar un pedido',
        texto: 'Si cancelaste con el proveedor, elimínalo. Solo se pueden eliminar pedidos pendientes; el stock no cambia.' },
    ],
  },

  /* ---------- Caja / Ventas ---------- */
  caja: {
    ruta: '#/caja/pos',
    pasos: [
      { titulo: 'Caja / Ventas', icono: 'shopping-cart',
        texto: 'Aquí cobras: buscas productos, los pones en el carrito y cobras. Cada venta cuenta como un cliente atendido.' },
      { objetivo: '#posBuscar', icono: 'search', titulo: 'Buscar un producto',
        texto: 'Escribe parte del nombre o la categoría. Con Enter agregas el primero de la lista.' },
      { objetivo: '#posLista', icono: 'plus', titulo: 'Agregar al carrito',
        texto: 'Toca un producto para sumarlo. Ves el precio de venta y cuántos quedan; los agotados no se pueden tocar.' },
      { objetivo: '#carrito', icono: 'shopping-cart', titulo: 'Venta actual',
        texto: 'Aquí están los productos de esta venta. Con − y + cambias la cantidad (o escribe el número) y con la X lo quitas.' },
      { objetivo: '.carrito-lista .stepper', icono: 'plus-circle', titulo: 'Cambiar cantidades',
        texto: 'No puedes pasar del stock disponible: si lo intentas, te avisamos cuántos quedan.' },
      { objetivo: ['#btnCobrar', '#carrito'], icono: 'check', titulo: 'Cobrar y comprobante',
        texto: 'Revisa el total y presiona «Cobrar». Se descuenta el stock y verás el comprobante, que puedes imprimir.' },
      { objetivo: '#listaHoy', icono: 'receipt', titulo: 'Ventas de hoy',
        texto: 'Todas las ventas del día con su ganancia. Toca una para volver a ver su comprobante.' },
      { objetivo: '[data-tab=historial]', icono: 'history', titulo: 'Historial',
        texto: 'Todas las ventas, con filtros por fecha y producto, el total vendido y la ganancia.' },
      { objetivo: '[data-tab=demanda]', icono: 'trending-up', titulo: () => S('Ventas al año', 'Demanda real'),
        texto: () => S('Compara lo que vendes de verdad con lo que tienes anotado y actualízalo con un botón.',
          'd_real = (unidades de los últimos n días / n) × 365. Al actualizar d se recalculan Q* y R.') },
      { objetivo: '[data-tab=llegadas]', icono: 'clock', titulo: () => S('Clientes por hora', 'Llegadas λ'),
        texto: () => S('Cuántos clientes llegan en cada hora del día. Sirve para decidir cuántas cajas abrir.',
          'λ por franja horaria a partir de las ventas (cada venta = un cliente), con la hora pico resaltada.') },
      { icono: 'graduation-cap', titulo: '¿Lo practicamos?',
        texto: 'En «Ayuda» → «Practicar: registrar una venta» puedes hacer una venta de prueba que no se guarda.' },
    ],
  },

  /* ---------- Atención en caja / Colas ---------- */
  colas: {
    ruta: '#/colas',
    pasos: [
      { titulo: () => S('Atención en caja', 'Teoría de colas'), icono: 'users',
        texto: () => S('Aquí decides cuántas cajas abrir para que los clientes no esperen demasiado, sin gastar de más.',
          'Análisis del sistema de cajas con los modelos M/M/1, M/M/s, M/M/1/K y M/M/s/K.') },
      { objetivo: ['.selector-momento', '#formColas'], icono: 'clock', titulo: () => S('Elige la hora', 'Parámetros'),
        texto: () => S('Elige «Hora del día» o «Día y hora» y la franja. Los clientes por hora se calculan con tus ventas.',
          'λ (desde las ventas o a mano), tiempo de atención (μ = 60/t), número de cajas s, capacidad K y costos Cs y Cw.') },
      { objetivo: '#fraseLlegadas', icono: 'users', titulo: 'Clientes que llegan',
        texto: 'Cuántos clientes llegan a esa hora y con cuántas ventas se calculó.' },
      { objetivo: '.selector-momento .stepper', icono: 'plus', titulo: 'Cajas abiertas',
        texto: 'Prueba con más o menos cajas y mira cómo cambian la espera y el costo.' },
      { objetivo: '#ajustes', icono: 'sliders-horizontal', titulo: 'Ajustes',
        texto: 'Minutos que tarda atender a un cliente, sueldo del cajero y costo de hacer esperar. Guárdalos para la próxima vez.' },
      { objetivo: ['.grid-grandes', '.modelo-card'], icono: 'gauge', titulo: 'Resultados',
        texto: () => S('Tiempo de espera, personas en fila, cajas recomendadas y costo por hora. «Ver cálculo» muestra la fórmula.',
          'Modelo detectado (notación de Kendall) y, debajo, ρ, P0, Lq, L, Wq, W y CT con sus fórmulas.') },
      { objetivo: ['.conclusion-grande', '#cardComparar .conclusion'], icono: 'lightbulb', titulo: 'Recomendación',
        texto: 'La conclusión en una frase: cuántas cajas te convienen y cuánto ahorras.' },
      { objetivo: '#cardComparar', icono: 'bar-chart-3', titulo: () => S('Comparar cajas', 'Optimización'),
        texto: () => S('Espera y costo con 1 a 6 cajas. La recomendada es la de menor costo total.',
          'Tabla s = 1…6 con CT(s) = s·Cs + L(s)·Cw; se resalta el óptimo.') },
      { objetivo: '#cardSim', icono: 'play', titulo: 'Simulación',
        texto: 'Presiona «Iniciar» para ver llegar a los clientes y formarse la fila. Sus promedios se acercan a los calculados.' },
    ],
  },

  /* ---------- Acerca del proyecto ---------- */
  acerca: {
    ruta: '#/acerca',
    pasos: [
      { objetivo: '#acercaHero', icono: 'graduation-cap', titulo: 'Acerca del proyecto',
        texto: 'Materia, título y datos del trabajo de Investigación Operativa II.' },
      { objetivo: '#acercaObjetivos', icono: 'target', titulo: 'Objetivos',
        texto: 'El objetivo general y los objetivos específicos del proyecto.' },
      { objetivo: '#acercaConexion', icono: 'workflow', titulo: 'Cómo se conecta todo',
        texto: 'Las ventas alimentan los dos modelos: la demanda para el inventario y las llegadas para las cajas.' },
      { objetivo: '#acercaInventarios', icono: 'package', titulo: 'Teoría de Inventarios',
        texto: 'Cada modelo de inventario con sus fórmulas.' },
      { objetivo: '#acercaColas', icono: 'users', titulo: 'Teoría de Colas',
        texto: 'Los modelos de colas que usa el sistema con sus fórmulas.' },
      { objetivo: '#acercaOptimizacion', icono: 'scale', titulo: 'Optimización de cajas',
        texto: 'Cómo se elige el número de cajas de menor costo total.' },
      { objetivo: '#acercaEquipo', icono: 'users-round', titulo: 'Integrantes',
        texto: 'Las personas del grupo y, al lado, las tecnologías usadas.' },
    ],
  },
};

/** «Guíame» de la pantalla actual (o de la indicada). */
function iniciarGuia(vista = vistaActual()) {
  const g = GUIAS[vista] || GUIAS.dashboard;
  // En Caja, el recorrido empieza en el punto de venta
  const ruta = vista === 'caja' ? '#/caja/pos' : g.ruta;
  return iniciarRecorrido(g.pasos, {
    nombre: `guia-${vista}`, ruta, preparar: g.preparar,
    mensajeFinal: 'Recorrido terminado. Si tienes dudas, abre «Ayuda».',
  });
}

/* ============================================================
   Prácticas: el recorrido espera a que el usuario haga cada acción
   Nada se guarda: cobrar y registrar pedido se simulan (modoPractica).
   ============================================================ */

const PRACTICAS = {
  venta: {
    titulo: 'Practicar: registrar una venta',
    ruta: '#/caja/pos',
    preparar: async () => {
      await abrirPestana('[data-tab=pos]');
      caja.carrito.clear();
      caja.busqueda = '';
      const b = document.getElementById('posBuscar');
      if (b) b.value = '';
      renderCarrito();
      renderListaPos();
    },
    pasos: [
      { icono: 'graduation-cap', titulo: 'Practiquemos una venta',
        texto: 'Vas a hacer una venta de prueba paso a paso. <strong>Es una práctica: no se guarda nada y el stock no cambia.</strong>' },
      { objetivo: '#posBuscar', icono: 'search', titulo: 'Busca un producto', enfocar: true,
        texto: 'Primero busca lo que el cliente quiere llevar.',
        pista: 'escribe «arroz» en el buscador.',
        esperar: () => (document.getElementById('posBuscar')?.value.trim().length || 0) >= 2 },
      { objetivo: '#posLista', icono: 'plus', titulo: 'Agrégalo al carrito',
        texto: 'La lista muestra solo los productos que coinciden.',
        pista: 'toca un producto de la lista.',
        esperar: () => caja.carrito.size > 0 },
      { objetivo: '.carrito-lista .stepper', diferido: true, icono: 'plus-circle', titulo: 'Cambia la cantidad',
        texto: 'El cliente lleva dos.',
        pista: 'presiona <strong>+</strong> para que sean 2 unidades.',
        esperar: () => [...caja.carrito.values()].some((c) => c >= 2) },
      { objetivo: '.carrito-totales', diferido: true, icono: 'wallet', titulo: 'Revisa el total',
        texto: 'Aquí ves cuánto cobrar y cuánto ganas con esta venta.' },
      { objetivo: '#btnCobrar', diferido: true, icono: 'check', titulo: 'Cobra',
        texto: 'Cuando el cliente paga, registra la venta.',
        pista: 'presiona «Cobrar».',
        esperar: () => modoPractica.eventos.has('venta') },
      { objetivo: '#comprobante', diferido: true, icono: 'receipt', titulo: 'El comprobante',
        texto: 'Así se ve el comprobante. En una venta real lo puedes imprimir con «Imprimir».' },
      { objetivo: '.modal-footer .btn-primario', diferido: true, icono: 'plus', titulo: 'Siguiente cliente',
        texto: 'Para atender al siguiente cliente, cierra el comprobante.',
        pista: 'presiona «Nueva venta».',
        esperar: () => !document.querySelector('.modal-fondo') },
      { icono: 'party-popper', titulo: '¡Muy bien!',
        texto: 'Ya sabes registrar una venta: buscar, agregar, ajustar la cantidad y cobrar. Cuando lo hagas de verdad, el stock se descuenta solo.' },
    ],
  },

  pedido: {
    titulo: 'Practicar: registrar un pedido',
    ruta: '#/pedidos',
    preparar: async () => { if (ped.filtro !== 'pendiente') { ped.filtro = 'pendiente'; await navegar(); } },
    pasos: [
      { icono: 'graduation-cap', titulo: 'Practiquemos un pedido',
        texto: 'Vas a anotar un pedido al proveedor. <strong>Es una práctica: no se guarda nada.</strong>' },
      { objetivo: '#btnNuevoPedido', icono: 'plus', titulo: 'Nuevo pedido',
        texto: 'Desde aquí (o desde la alerta «Pedir ya») anotas lo que pides.',
        pista: 'presiona «Nuevo pedido».',
        esperar: () => !!document.querySelector('.modal select[name=producto]') },
      { objetivo: '.modal select[name=producto]', diferido: true, icono: 'package', titulo: 'Elige el producto',
        texto: 'Los que dicen «pedir ya» aparecen primero.',
        pista: 'elige un producto de la lista.',
        esperar: () => !!document.querySelector('.modal select[name=producto]')?.value },
      { objetivo: '.modal .modal-footer .btn-primario', diferido: true, icono: 'arrow-right', titulo: 'Continúa',
        texto: 'Ahora verás la cantidad sugerida.',
        pista: 'presiona «Continuar».',
        esperar: () => !!document.querySelector('.modal [name=cantidad]') },
      { objetivo: () => document.querySelector('.modal [name=cantidad]')?.closest('.campo'), diferido: true, icono: 'calculator', titulo: 'Cantidad sugerida',
        texto: () => S('Es la cantidad ideal a pedir para gastar lo menos posible al año. Puedes cambiarla.',
          'Es Q* redondeado (lote económico). Puedes cambiarla.') },
      { objetivo: () => document.querySelector('.modal [name=proveedor]')?.closest('.campo'), diferido: true, icono: 'store', titulo: 'Proveedor',
        texto: 'Opcional. Si ya lo escribiste antes, aparece como sugerencia.' },
      { objetivo: () => document.querySelector('.modal [name=fecha_estimada]')?.closest('.campo'), diferido: true, icono: 'calendar', titulo: 'Llegada estimada',
        texto: 'Es hoy + los días que tarda el proveedor. Ajústala si el proveedor te dio otra fecha.' },
      { objetivo: '.modal [type=submit]', diferido: true, icono: 'check', titulo: 'Registra el pedido',
        texto: 'El pedido quedará como «Pendiente».',
        pista: 'presiona «Registrar pedido».',
        esperar: () => modoPractica.eventos.has('pedido') },
      { objetivo: ['[data-recibir]', '.pedidos-lista', '#btnNuevoPedido'], icono: 'package-check', titulo: 'Cuando llegue',
        texto: 'Cuando recibas la mercadería, presiona «Marcar recibido» en su pedido y confirma: el stock sube solo.' },
      { icono: 'party-popper', titulo: '¡Listo!',
        texto: 'Ya sabes registrar un pedido y recibirlo. Los productos con pedido pendiente muestran «En camino».' },
    ],
  },
};

function iniciarPractica(clave) {
  const pr = PRACTICAS[clave];
  return iniciarRecorrido(pr.pasos, {
    nombre: `practica-${clave}`, ruta: pr.ruta, preparar: pr.preparar, practica: true,
    mensajeFinal: '¡Práctica terminada! No se guardó ningún dato.',
    alCerrar: () => { if (document.querySelector('.modal-fondo')) cerrarModal(); },
  });
}
