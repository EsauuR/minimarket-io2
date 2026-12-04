const decisiones = {
  productos: [],
};

vistas.decisiones = async function () {
  decisiones.productos = await api('/inventarios');
  if (!decisiones.productos.length) {
    $contenido.innerHTML = `<div class="card">${estadoVacio({
      icono: 'package-open',
      titulo: 'Necesitas productos para comparar decisiones',
      texto: 'Agrega un producto en Inventarios para construir una matriz de resultados.',
      accion: '<a class="btn btn-primario" href="#/inventarios">Ir a Inventarios</a>',
    })}</div>`;
    return;
  }

  $contenido.innerHTML = `
    <div class="card decision-form-card">
      <div class="card-header">
        <div>
          <h2>Matriz de decisiones de compra</h2>
          <p class="sub"><strong>¿Para qué sirve?</strong> Te ayuda a elegir cuánto pedir según distintos escenarios de demanda. Compara una matriz de beneficios o resultados monetarios estimados: ingresos por las unidades vendidas menos el costo de la compra nueva. No es una matriz de costos y no incluye gastos de operación, impuestos ni almacenamiento.</p>
        </div>
      </div>

      <p class="decision-resumen-corto">${S(
    'Elige un producto, revisa las demandas y cantidades sugeridas o edítalas. La matriz se actualiza al cambiar los datos; pulsa Calcular para ver la recomendación.',
    'Elige un producto, edita demandas y cantidades, revisa la matriz estimada y pulsa Calcular para ver el procedimiento del criterio seleccionado.',
  )}</p>
      <div class="aviso aviso-info decision-explicacion-matriz">
        ${ico('info')}
        <div><strong>Matriz de beneficios (resultados monetarios estimados), no de costos.</strong>
          Cada celda se calcula automáticamente como ingresos por las unidades que se venderían menos el costo de la compra nueva.
          Elige un producto y edita demandas y cantidades de pedido para ver la estimación actualizarse antes de calcular.
          No incluye operación, impuestos ni almacenamiento.</div>
      </div>

      <details class="decision-nota-desplegable solo-simple">
        <summary>Reglas de cálculo y qué no incluye</summary>
        <p class="formula-nota">El resultado de caja es el ingreso de las ventas menos el costo de las unidades del nuevo pedido. El stock que ya tenías no se vuelve a cobrar: sus unidades vendidas generan ingresos. Las unidades sobrantes se muestran como inventario que sigue disponible, no como pérdida. No se incluyen gastos de operación, impuestos ni costo de almacenamiento.</p>
      </details>

      <form id="formDecisiones" novalidate>
        <div class="decision-controles">
          <div class="form-grid form-grid-4">
            <label class="campo">
              <span>Producto</span>
              <select class="select select-ancho" name="producto_id">
                ${decisiones.productos.map((producto) => `<option value="${producto.id}">${esc(producto.nombre)}</option>`).join('')}
              </select>
              <small class="ayuda decision-precio-producto" id="detallePrecioDecision" aria-live="polite"></small>
              <small class="error" data-error="producto_id"></small>
            </label>
            <label class="campo">
              <span>Período de análisis</span>
              <div class="input-unidad">
                <input name="horizonte_dias" type="number" min="1" max="365" step="1" value="30" required />
                <em>días</em>
              </div>
              <small class="ayuda" id="ayudaDemanda">Las sugerencias se calculan con las ventas registradas en el período anterior.</small>
              <small class="error" data-error="horizonte_dias"></small>
            </label>
            <label class="campo">
              <span>Criterio de decisión</span>
              <select class="select select-ancho" name="criterio">
                <option value="equilibrada">Equilibrado (Laplace)</option>
                <option value="optimista">Optimista (Maximax)</option>
                <option value="prudente">Prudente (Wald / Maximin)</option>
                <option value="hurwicz">Hurwicz (optimismo ponderado)</option>
                <option value="savage">Savage (minimax arrepentimiento)</option>
                <option value="vme">VME (valor monetario esperado)</option>
              </select>
              <small class="ayuda" id="ayudaCriterio"></small>
            </label>
          </div>
        </div>

        <details class="decision-nota-desplegable">
          <summary>¿Cómo se sugieren las cantidades?</summary>
          <p class="formula-nota">Las cantidades se sugieren automáticamente con las ventas recientes del producto; si no hay ventas, se usa su demanda anual guardada. Demanda baja/normal/alta = 80%/100%/120% de esa referencia; pedidos pequeño/medio/grande = 50%/100%/150%. No necesitas llenarlas desde cero: puedes ajustarlas si conoces una promoción, temporada u otra circunstancia.</p>
        </details>

        <div class="acciones-fila">
          <button type="button" class="btn" id="btnSugerencias">${ico('refresh-cw')} Restablecer cantidades</button>
          <button type="submit" class="btn btn-primario" id="btnCalcularDecisiones">${ico('calculator')} Calcular matriz y árbol</button>
        </div>

        <section class="decision-probabilidades" id="probabilidadesVme" hidden>
          <h3>Probabilidades para el VME</h3>
          <p>Indica qué tan probable consideras cada nivel de demanda. Deben sumar 100%; al inicio se reparten por igual.</p>
          <div class="form-grid form-grid-4">
            ${['Baja', 'Normal', 'Alta'].map((nivel, indice) => `
              <label class="campo">
                <span>Demanda ${nivel.toLowerCase()}</span>
                <div class="input-unidad">
                  <input name="probabilidad_${indice}" type="number" min="0" max="100" step="0.001" value="${[33.333, 33.333, 33.334][indice]}" required />
                  <em>%</em>
                </div>
                <small class="error" data-error="probabilidad_${indice}"></small>
              </label>`).join('')}
          </div>
          <p class="ayuda" id="sumaProbabilidades"></p>
          <small class="error" data-error="probabilidades"></small>
        </section>

        <section class="decision-probabilidades" id="coeficienteHurwicz" hidden>
          <h3>Coeficiente de optimismo de Hurwicz</h3>
          <p>α = 0 da todo el peso al peor resultado; α = 1, al mejor. El valor inicial 0.5 pondera ambos por igual.</p>
          <div class="form-grid form-grid-4">
            <label class="campo">
              <span>Coeficiente de optimismo (α)</span>
              <div class="input-unidad">
                <input name="coeficiente_optimismo" type="number" min="0" max="1" step="0.01" value="0.5" />
                <em>0–1</em>
              </div>
              <small class="error" data-error="coeficiente_optimismo"></small>
            </label>
          </div>
        </section>

        <div id="conclusionDecisiones"></div>

        <div class="tabla-wrap">
          <table class="tabla-decisiones">
            <thead>
              <tr>
                <th scope="col">Alternativas de pedido</th>
                ${['Baja', 'Normal', 'Alta'].map((nivel, indice) => `
                  <th scope="col">
                    <div class="decision-encabezado">
                      <strong>Estado de naturaleza: demanda ${nivel.toLowerCase()}</strong>
                      <label class="campo">
                        <span>Demanda estimada</span>
                        <div class="input-unidad">
                          <input class="input-tabla" name="demanda_${indice}" type="number" min="0" max="10000000" step="1" value="0" required />
                          <em>unidades</em>
                        </div>
                        <small class="error" data-error="demanda_${indice}"></small>
                      </label>
                    </div>
                  </th>`).join('')}
                <th scope="col" id="encabezadoProcedimiento" class="decision-procedimiento-col" hidden>Resultado del criterio</th>
                <th scope="col" class="decision-vme-col" hidden>Valor monetario esperado (VME)</th>
              </tr>
            </thead>
            <tbody>
              ${['Pequeño', 'Medio', 'Grande'].map((tamano, indice) => `
                <tr id="pedido_fila_${indice}">
                  <th scope="row">
                    <label class="campo">
                      <span class="decision-fila-titulo">Pedido ${tamano.toLowerCase()} <span class="decision-badge-rec" id="badge_rec_${indice}" hidden>Recomendado</span></span>
                      <div class="input-unidad">
                        <input class="input-tabla" name="pedido_${indice}" type="number" min="0" max="10000000" step="1" value="0" required />
                        <em>unidades</em>
                      </div>
                      <small class="error" data-error="pedido_${indice}"></small>
                    </label>
                  </th>
                  ${[0, 1, 2].map((escenario) => `
                    <td id="pago_${indice}_${escenario}" class="num decision-pago">
                      <span class="decision-vacio">Ingresa demandas y pedidos</span>
                    </td>`).join('')}
                  <td id="procedimiento_${indice}" class="num decision-procedimiento-col" hidden><span class="decision-vacio">—</span></td>
                  <td id="vme_${indice}" class="num decision-vme-col" hidden>
                    <span class="decision-vacio">—</span>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>

        <p class="sub">${S(
    'Cada celda muestra el resultado monetario estimado para ese pedido si ocurre la demanda de la columna. En pantallas pequeñas puedes deslizar la tabla horizontalmente.',
    'Filas: alternativas de pedido. Columnas: escenarios de demanda. Los importes se calculan con los datos del producto y se actualizan al editar las cantidades.',
  )}</p>
        <p class="error error-general" id="errorDecisiones"></p>
      </form>
    </div>
    <div id="resultadoDecisiones"></div>`;

  const form = document.getElementById('formDecisiones');
  const selectProducto = form.elements.producto_id;
  const inputHorizonte = form.elements.horizonte_dias;
  const selectCriterio = form.elements.criterio;
  const panelProbabilidades = document.getElementById('probabilidadesVme');
  const panelHurwicz = document.getElementById('coeficienteHurwicz');

  const actualizarVistaPreviaDecisiones = () => {
    const producto = decisiones.productos.find((p) => p.id === Number(selectProducto.value));
    const demandas = [0, 1, 2].map((indice) => form.elements[`demanda_${indice}`].value);
    const pedidos = [0, 1, 2].map((indice) => form.elements[`pedido_${indice}`].value);
    const valoresValidos = (valores) => valores.every((valor) =>
      valor !== '' && Number.isInteger(Number(valor)) && Number(valor) >= 0 && Number(valor) <= 10000000);

    [0, 1, 2].forEach((fila) => {
      [0, 1, 2].forEach((columna) => {
        const celda = document.getElementById(`pago_${fila}_${columna}`);
        if (!producto || !valoresValidos(demandas) || !valoresValidos(pedidos)) {
          celda.innerHTML = '<span class="decision-vacio">Completa demandas y pedidos válidos</span>';
          return;
        }
        const pedido = Number(pedidos[fila]);
        const demanda = Number(demandas[columna]);
        const disponibles = producto.stock_actual + pedido;
        const vendidas = Math.min(disponibles, demanda);
        const sobrantes = Math.max(disponibles - demanda, 0);
        const demandaNoAtendida = Math.max(demanda - disponibles, 0);
        const ingresos = Math.round(vendidas * producto.precio_venta * 100) / 100;
        const costoPedido = Math.round(pedido * producto.costo_unitario * 100) / 100;
        const resultadoCaja = Math.round((ingresos - costoPedido) * 100) / 100;
        const tono = resultadoCaja > 0
          ? 'decision-monto-ok'
          : (resultadoCaja < 0 ? 'decision-monto-neg' : 'decision-monto-cero');
        celda.innerHTML = `
          <strong class="decision-monto ${tono}">${fmtBs(resultadoCaja)}</strong>
          <small>${fmtBs(ingresos)} ingresos − ${fmtBs(costoPedido)} pedido</small>
          <small>Estimado · ${fmtNum(vendidas)} vendidas · ${fmtNum(sobrantes)} sobrantes${demandaNoAtendida ? ` · ${fmtNum(demandaNoAtendida)} no atendidas` : ''}</small>`;
      });
    });
  };

  const actualizarDetalleProducto = () => {
    const producto = decisiones.productos.find((p) => p.id === Number(selectProducto.value));
    document.getElementById('detallePrecioDecision').innerHTML = producto
      ? `Precio de venta: <strong>${fmtBs(producto.precio_venta)}</strong> · Costo unitario: <strong>${fmtBs(producto.costo_unitario)}</strong>`
      : '';
  };

  let ultimoResultado = null;
  let solicitudSugerencias = 0;

  const criterios = {
    optimista: ['Optimista (Maximax)', 'De cada pedido toma su mejor resultado posible y elige el mayor.'],
    prudente: ['Prudente (Wald / Maximin)', 'De cada pedido toma su peor resultado y elige el menos desfavorable.'],
    equilibrada: ['Equilibrado (Laplace)', 'Compara el promedio de los resultados, suponiendo los escenarios igualmente posibles.'],
    hurwicz: ['Hurwicz', 'Pondera el mejor y el peor resultado de cada pedido según tu coeficiente de optimismo α.'],
    savage: ['Savage (minimax arrepentimiento)', 'Compara cuánto dejarías de ganar frente al mejor pedido para cada demanda y minimiza el peor arrepentimiento.'],
    vme: ['VME (valor monetario esperado)', 'Multiplica el resultado de cada escenario por su probabilidad y elige el mayor promedio ponderado.'],
  };

  const actualizarAyudaCriterio = () => {
    document.getElementById('ayudaCriterio').textContent = criterios[selectCriterio.value][1];
  };

  const actualizarPanelVme = () => {
    const esVme = selectCriterio.value === 'vme';
    panelProbabilidades.hidden = !esVme;
    document.querySelectorAll('.decision-vme-col').forEach((celda) => {
      celda.hidden = !esVme || esAcademico();
    });
    document.querySelectorAll('.decision-procedimiento-col').forEach((celda) => {
      celda.hidden = !esAcademico() || !ultimoResultado;
    });
    document.getElementById('btnCalcularDecisiones').innerHTML =
      `${ico('calculator')} ${esAcademico() ? 'Calcular procedimiento' : (esVme ? 'Calcular matriz y árbol' : 'Calcular matriz')}`;
    if (!panelProbabilidades.hidden) actualizarSumaProbabilidades();
  };

  const actualizarPanelHurwicz = () => {
    panelHurwicz.hidden = selectCriterio.value !== 'hurwicz';
  };

  const actualizarSumaProbabilidades = () => {
    const valores = [0, 1, 2].map((indice) => Number(form.elements[`probabilidad_${indice}`].value));
    const suma = valores.reduce((total, valor) => total + valor, 0);
    const ayuda = document.getElementById('sumaProbabilidades');
    const valida = valores.every(Number.isFinite) && Math.abs(suma - 100) <= 0.0001;
    ayuda.className = valida ? 'ayuda' : 'error';
    ayuda.textContent = valida
      ? 'Las probabilidades suman 100%.'
      : `Las probabilidades deben sumar 100% (suma actual: ${fmtNum(suma)}%).`;
  };

  actualizarAyudaCriterio();
  actualizarPanelVme();
  actualizarPanelHurwicz();
  actualizarDetalleProducto();
  actualizarVistaPreviaDecisiones();

  const restablecer = async () => {
    const producto = decisiones.productos.find((p) => p.id === Number(selectProducto.value));
    const dias = Number(inputHorizonte.value);
    if (!producto || !Number.isInteger(dias) || dias < 1 || dias > 365) return false;

    const solicitud = ++solicitudSugerencias;
    const botonCalcular = document.getElementById('btnCalcularDecisiones');
    botonCalcular.disabled = true;
    ultimoResultado = null;
    limpiarResultadosDecisiones();
    actualizarVistaPreviaDecisiones();
    try {
      const demandaHistorica = await api(`/ventas/demanda?dias=${dias}`);
      if (solicitud !== solicitudSugerencias) return false;
      const historialProducto = demandaHistorica.productos.find((p) => p.id === producto.id);
      if (!historialProducto || demandaHistorica.dias !== dias) {
        throw new Error('El historial no incluye el período o producto seleccionado.');
      }
      const unidadesVendidas = Number(historialProducto.unidades_periodo);
      if (!Number.isFinite(unidadesVendidas) || unidadesVendidas < 0) {
        throw new Error('El historial devolvió una cantidad de ventas inválida.');
      }
      const hayVentas = unidadesVendidas > 0;
      const demandaBase = Math.round(hayVentas
        ? (unidadesVendidas * dias) / demandaHistorica.dias
        : (producto.demanda_anual * dias) / 365);

      const demandasSugeridas = [0.8, 1, 1.2].map((factor) => Math.max(0, Math.round(demandaBase * factor)));
      const pedidosSugeridos = [0.5, 1, 1.5].map((factor) => Math.max(0, Math.round(demandaBase * factor)));

      demandasSugeridas.forEach((demanda, indice) => {
        form.elements[`demanda_${indice}`].value = demanda;
      });
      pedidosSugeridos.forEach((cantidad, indice) => {
        form.elements[`pedido_${indice}`].value = cantidad;
      });

      document.getElementById('ayudaDemanda').textContent = hayVentas
        ? `Referencia: ${fmtNum(unidadesVendidas)} unidades vendidas en los ${demandaHistorica.dias} días completos anteriores.`
        : `Sin ventas registradas en los ${demandaHistorica.dias} días completos anteriores; se usa la demanda anual guardada como referencia.`;
      document.getElementById('errorDecisiones').textContent = '';
      botonCalcular.disabled = false;
      actualizarVistaPreviaDecisiones();
      return true;
    } catch (error) {
      if (solicitud === solicitudSugerencias) {
        document.getElementById('errorDecisiones').textContent = `No se pudieron cargar las ventas anteriores: ${error.message}`;
        botonCalcular.disabled = false;
      }
      return false;
    }
  };

  selectProducto.addEventListener('change', () => {
    actualizarDetalleProducto();
    actualizarVistaPreviaDecisiones();
    restablecer();
  });
  inputHorizonte.addEventListener('change', () => { restablecer(); });
  selectCriterio.addEventListener('change', () => {
    actualizarAyudaCriterio();
    actualizarPanelVme();
    actualizarPanelHurwicz();
    ultimoResultado = null;
    limpiarResultadosDecisiones();
    actualizarVistaPreviaDecisiones();
    limpiarErroresForm(form);
  });
  document.getElementById('btnSugerencias').addEventListener('click', restablecer);

  form.addEventListener('input', (evento) => {
    const nombre = evento.target.name || '';
    if (nombre === 'coeficiente_optimismo') {
      ultimoResultado = null;
      limpiarResultadosDecisiones();
    } else if (/^probabilidad_/.test(nombre)) {
      actualizarSumaProbabilidades();
      ultimoResultado = null;
      limpiarResultadosDecisiones();
    } else if (/^(demanda|pedido)_/.test(nombre)) {
      ultimoResultado = null;
      limpiarResultadosDecisiones();
    }
    if (/^(coeficiente_optimismo|probabilidad_|demanda_|pedido_)/.test(nombre)) actualizarVistaPreviaDecisiones();
  });

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    limpiarErroresForm(form);
    document.getElementById('errorDecisiones').textContent = '';
    ultimoResultado = null;
    limpiarResultadosDecisiones();
    actualizarVistaPreviaDecisiones();
    const datos = {
      producto_id: selectProducto.value,
      horizonte_dias: inputHorizonte.value,
      demandas: [0, 1, 2].map((indice) => form.elements[`demanda_${indice}`].value),
      pedidos: [0, 1, 2].map((indice) => form.elements[`pedido_${indice}`].value),
    };
    if (selectCriterio.value === 'vme') {
      datos.probabilidades = [0, 1, 2].map((indice) => form.elements[`probabilidad_${indice}`].value);
    }
    if (selectCriterio.value === 'hurwicz') {
      datos.coeficiente_optimismo = form.elements.coeficiente_optimismo.value;
    }
    const boton = document.getElementById('btnCalcularDecisiones');
    const resultado = document.getElementById('resultadoDecisiones');
    boton.disabled = true;
    resultado.innerHTML = '<div class="cargando"><span class="spinner"></span> Calculando resultados…</div>';
    try {
      ultimoResultado = await api('/decisiones/analizar', { method: 'POST', body: datos });
      mostrarMatrizDecisiones(ultimoResultado, selectCriterio.value);
    } catch (error) {
      Object.entries(error.errores || {}).forEach(([campo, mensaje]) => {
        if (campo.startsWith('demandas.') || campo.startsWith('pedidos.')) {
          const [tipo, indice] = campo.split('.');
          const nombre = tipo === 'demandas' ? `demanda_${indice}` : `pedido_${indice}`;
          mostrarErrorCampo(form, nombre, mensaje);
        } else if (campo.startsWith('probabilidades.')) {
          const indice = campo.split('.')[1];
          mostrarErrorCampo(form, `probabilidad_${indice}`, mensaje);
        } else if (campo === 'probabilidades') {
          mostrarErrorCampo(form, 'probabilidades', mensaje);
        } else mostrarErrorCampo(form, campo, mensaje);
      });
      resultado.innerHTML = '';
      document.getElementById('errorDecisiones').textContent = error.message;
    } finally {
      boton.disabled = false;
    }
  });

  await restablecer();
};

function limpiarResultadosDecisiones() {
  limpiarRecomendacionDecisiones();
  document.querySelectorAll('.decision-procedimiento-col').forEach((celda) => {
    celda.hidden = true;
    if (celda.tagName === 'TD') celda.innerHTML = '<span class="decision-vacio">—</span>';
  });
  [0, 1, 2].forEach((fila) => {
    [0, 1, 2].forEach((columna) => {
      const celda = document.getElementById(`pago_${fila}_${columna}`);
      if (celda) celda.innerHTML = '<span class="decision-vacio">Ingresa demandas y pedidos</span>';
    });
    const celdaVme = document.getElementById(`vme_${fila}`);
    if (celdaVme) celdaVme.innerHTML = '<span class="decision-vacio">—</span>';
  });
}

function limpiarRecomendacionDecisiones() {
  document.getElementById('resultadoDecisiones').innerHTML = '';
  document.getElementById('conclusionDecisiones').innerHTML = '';
  [0, 1, 2].forEach((fila) => {
    const filaTabla = document.getElementById(`pedido_fila_${fila}`);
    if (filaTabla) filaTabla.classList.remove('decision-elegida');
    const badge = document.getElementById(`badge_rec_${fila}`);
    if (badge) badge.hidden = true;
  });
}

/**
 * Explica por qué la cantidad recomendada aquí puede diferir del lote económico (Q*)
 * que muestra Inventario: responden preguntas distintas.
 */
function notaLoteEconomico(resultado, academico) {
  const eoq = decisiones.productos.find((p) => p.id === resultado.producto.id)?.eoq;
  if (!eoq || !Number.isFinite(eoq.Q)) return '';
  const q = fmtNum(Math.round(eoq.Q));
  const t = fmtNum(Math.round(eoq.T));
  const dias = fmtNum(resultado.horizonte_dias);
  const texto = academico
    ? `El modelo EOQ de Inventarios da <strong>Q* = ${q} u</strong> (T ≈ ${t} días): minimiza el costo total anual
       suponiendo demanda conocida y constante, e incluye K y h. Esta matriz evalúa otra decisión: el pedido para un
       horizonte de ${dias} días con demanda incierta, usando solo ingresos menos costo de compra (sin K ni h).
       Por eso las cantidades no tienen por qué coincidir; se complementan.`
    : `¿Por qué no coincide con Inventario? Allí se sugiere pedir <strong>${q} unidades cada ${t} días</strong>,
       que es lo más barato a largo plazo si la demanda se mantiene estable. Aquí la pregunta es otra:
       cuánto comprar para los próximos <strong>${dias} días</strong> si no sabes cuánto vas a vender.
       Úsalo para ajustar la compra cuando esperas cambios (una promoción, una temporada o un producto nuevo).`;
  return `<p class="decision-nota-eoq">${ico('info')} <span>${texto}</span></p>`;
}

function mostrarMatrizDecisiones(resultado, criterio) {
  const producto = resultado.producto;
  const nombres = {
    optimista: ['Optimista (Maximax)', 'De cada pedido toma su mejor resultado posible y elige el mayor.'],
    prudente: ['Prudente (Wald / Maximin)', 'De cada pedido toma su peor resultado y elige el menos desfavorable.'],
    equilibrada: ['Equilibrado (Laplace)', 'Compara el promedio de los resultados, suponiendo los escenarios igualmente posibles.'],
    hurwicz: ['Hurwicz', 'Combina el mejor y el peor resultado según el coeficiente de optimismo elegido.'],
    savage: ['Savage (minimax arrepentimiento)', 'Minimiza el mayor arrepentimiento posible frente al mejor pedido para cada nivel de demanda.'],
    vme: ['VME (valor monetario esperado)', 'Multiplica el resultado de cada escenario por su probabilidad y elige el mayor promedio ponderado.'],
  };
  const pedidoRecomendado = resultado.recomendaciones[criterio];
  const filaRecomendada = resultado.filas.find((fila) => fila.cantidad === pedidoRecomendado);
  const esModoAcademico = esAcademico();
  const etiquetasProcedimiento = {
    optimista: 'Máximo por alternativa',
    prudente: 'Mínimo por alternativa',
    equilibrada: 'Promedio por alternativa',
    hurwicz: 'Índice de Hurwicz',
    savage: 'Arrepentimiento máximo',
    vme: 'Valor monetario esperado',
  };
  const encabezadoProcedimiento = document.getElementById('encabezadoProcedimiento');
  encabezadoProcedimiento.textContent = etiquetasProcedimiento[criterio];
  encabezadoProcedimiento.hidden = !esModoAcademico;
  document.querySelectorAll('.decision-procedimiento-col').forEach((celda) => {
    celda.hidden = !esModoAcademico;
  });
  const medidas = {
    optimista: ['mejor resultado posible', filaRecomendada.mejor_caso],
    prudente: ['peor resultado garantizado', filaRecomendada.peor_caso],
    equilibrada: ['resultado promedio', filaRecomendada.promedio],
    hurwicz: [`índice Hurwicz (α = ${fmtNum(resultado.coeficiente_optimismo)})`, filaRecomendada.hurwicz],
    savage: ['peor arrepentimiento posible, que se minimiza', filaRecomendada.maximo_arrepentimiento],
    vme: ['valor monetario esperado', filaRecomendada.vme],
  };
  const otrosCriterios = Object.entries(resultado.recomendaciones)
    .filter(([otroCriterio, pedido]) => otroCriterio !== criterio && pedido !== pedidoRecomendado)
    .map(([otroCriterio, pedido]) => `${nombres[otroCriterio][0]}: ${fmtNum(pedido)} unidades`);
  const comparacion = otrosCriterios.length
    ? `Otros criterios recomiendan algo distinto: ${otrosCriterios.join('; ')}.`
    : 'Los demás criterios también recomiendan esta cantidad.';
  const textoConclusion = criterio === 'vme'
    ? `<p><strong>VME (valor monetario esperado): ${fmtBs(filaRecomendada.vme)}.</strong>
        Por eso, conviene pedir <strong>${fmtNum(pedidoRecomendado)} unidades</strong>. ${comparacion}</p>`
    : `<p>Con <strong>${nombres[criterio][0]}</strong>, conviene pedir
        <strong>${fmtNum(pedidoRecomendado)} unidades</strong>. Su ${medidas[criterio][0]} es
        <strong>${fmtBs(medidas[criterio][1])}</strong>. ${comparacion}</p>`;
  document.getElementById('conclusionDecisiones').innerHTML = esModoAcademico ? '' : `
    <section class="card tarjeta-conclusion">
      ${ico('lightbulb')}
      <div>
        <h3>Conclusión de la decisión</h3>
        ${textoConclusion}
        ${notaLoteEconomico(resultado, false)}
      </div>
    </section>`;
  const tablaArrepentimientos = criterio === 'savage' ? `
    <section class="decision-arrepentimientos">
      <h3>Matriz de arrepentimientos</h3>
      <p class="sub">Cada celda indica cuánto se deja de ganar frente al mejor pedido para esa demanda. Savage elige la fila con el menor máximo arrepentimiento.</p>
      <div class="tabla-wrap">
        <table class="tabla-decisiones">
          <thead><tr>
            <th scope="col">Alternativa</th>
            ${resultado.escenarios.map((escenario) => `<th scope="col">Demanda ${esc(escenario.nombre.toLowerCase())}</th>`).join('')}
            <th scope="col">Máximo arrepentimiento</th>
          </tr></thead>
          <tbody>
            ${resultado.filas.map((fila) => `
              <tr class="${fila.cantidad === pedidoRecomendado ? 'decision-elegida' : ''}">
                <th scope="row">${esc(fila.nombre)} · ${fmtNum(fila.cantidad)} u</th>
                ${fila.arrepentimientos.map((arrepentimiento) => `<td class="num">${fmtBs(arrepentimiento)}</td>`).join('')}
                <td class="num"><strong>${fmtBs(fila.maximo_arrepentimiento)}</strong></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>` : '';
  const pasosPorAlternativa = resultado.filas.map((fila) => {
    const valores = fila.pagos.map((pago) => fmtBs(pago.resultado_caja));
    let operacion;
    if (criterio === 'optimista') operacion = `máx(${valores.join('; ')}) = ${fmtBs(fila.mejor_caso)}`;
    else if (criterio === 'prudente') operacion = `mín(${valores.join('; ')}) = ${fmtBs(fila.peor_caso)}`;
    else if (criterio === 'equilibrada') operacion = `(${valores.join(' + ')}) ÷ 3 = ${fmtBs(fila.promedio)}`;
    else if (criterio === 'hurwicz') {
      operacion = `${fmtNum(resultado.coeficiente_optimismo)} × ${fmtBs(fila.mejor_caso)} + ${fmtNum(1 - resultado.coeficiente_optimismo)} × ${fmtBs(fila.peor_caso)} = ${fmtBs(fila.hurwicz)}`;
    } else if (criterio === 'savage') {
      operacion = `máx(${fila.arrepentimientos.map((valor) => fmtBs(valor)).join('; ')}) = ${fmtBs(fila.maximo_arrepentimiento)}`;
    } else {
      const aportes = fila.pagos.map((pago, indice) =>
        `${fmtNum(resultado.escenarios[indice].probabilidad)}% × ${fmtBs(pago.resultado_caja)}`);
      operacion = `${aportes.join(' + ')} = ${fmtBs(fila.vme)}`;
    }
    return `<li class="${fila.cantidad === pedidoRecomendado ? 'decision-elegida' : ''}">
      <strong>${esc(fila.nombre)} · ${fmtNum(fila.cantidad)} unidades</strong>
      <span>${operacion}</span>
    </li>`;
  }).join('');
  const seleccionPor = criterio === 'savage' ? 'el menor arrepentimiento máximo' : 'el mayor valor de la columna';
  const procedimientoAcademico = `
    <section class="card decision-academico-procedimiento">
      <div class="card-header">
        <div>
          <h2>Procedimiento aplicado: ${esc(nombres[criterio][0])}</h2>
          <p class="sub">${esc(nombres[criterio][1])}</p>
        </div>
      </div>
      <p>La columna <strong>${esc(etiquetasProcedimiento[criterio])}</strong> resume el cálculo para cada fila de la matriz. Compara esos valores y selecciona la alternativa con ${seleccionPor}.</p>
      <ol class="decision-pasos-alternativa">${pasosPorAlternativa}</ol>
      ${tablaArrepentimientos}
      <div class="decision-recomendacion">
        <strong>Resultado:</strong> pedir ${fmtNum(pedidoRecomendado)} unidades.
        El valor del criterio es <strong>${fmtBs(medidas[criterio][1])}</strong>.
      </div>
      ${notaLoteEconomico(resultado, true)}
    </section>`;
  resultado.filas.forEach((fila, indiceFila) => {
    const esRecomendada = fila.cantidad === pedidoRecomendado;
    const filaTabla = document.getElementById(`pedido_fila_${indiceFila}`);
    filaTabla.classList.toggle('decision-elegida', esRecomendada);
    const badge = document.getElementById(`badge_rec_${indiceFila}`);
    if (badge) badge.hidden = !esRecomendada;
    document.getElementById(`vme_${indiceFila}`).innerHTML = `<strong>${fmtBs(fila.vme)}</strong>`;
    const metrica = {
      optimista: fila.mejor_caso,
      prudente: fila.peor_caso,
      equilibrada: fila.promedio,
      hurwicz: fila.hurwicz,
      savage: fila.maximo_arrepentimiento,
      vme: fila.vme,
    }[criterio];
    document.getElementById(`procedimiento_${indiceFila}`).innerHTML = `
      <strong>${fmtBs(metrica)}</strong>${esRecomendada ? '<small>Elegido</small>' : ''}`;
    fila.pagos.forEach((pago, indiceColumna) => {
      const tono = pago.resultado_caja > 0
        ? 'decision-monto-ok'
        : (pago.resultado_caja < 0 ? 'decision-monto-neg' : 'decision-monto-cero');
      document.getElementById(`pago_${indiceFila}_${indiceColumna}`).innerHTML = `
        <strong class="decision-monto ${tono}">${fmtBs(pago.resultado_caja)}</strong>
        <small>${fmtBs(pago.ingresos)} ingresos − ${fmtBs(pago.costo_pedido)} pedido</small>
        <small>${fmtNum(pago.vendidas)} vendidas · ${fmtNum(pago.sobrantes)} sobrantes${pago.demanda_no_atendida ? ` · ${fmtNum(pago.demanda_no_atendida)} no atendidas` : ''}</small>`;
    });
  });
  if (esModoAcademico) {
    document.getElementById('resultadoDecisiones').innerHTML = procedimientoAcademico;
    return;
  }
  const arbol = criterio === 'vme' ? `
    <section class="decision-arbol-seccion">
      <h3>Árbol de decisión para VME</h3>
      <p>Cada rama muestra el resultado de caja y su aporte ponderado al VME (probabilidad × resultado). Se suman los tres aportes para obtener el VME de cada pedido; como se comparan resultados monetarios, se elige el VME mayor.</p>
      <div class="decision-arbol" role="region" aria-label="Diagrama del árbol de decisión">
        <svg class="decision-arbol-svg" viewBox="0 0 850 420" role="img" aria-labelledby="tituloArbolDecision descripcionArbolDecision">
          <title id="tituloArbolDecision">Árbol de decisión para comparar pedidos</title>
          <desc id="descripcionArbolDecision">Cada alternativa de pedido muestra su VME total. Sus ramas muestran la probabilidad, el resultado monetario y el aporte ponderado de cada demanda al VME.</desc>
          <path class="decision-svg-tronco" d="M58 210 H112 M112 78 V342"/>
          <g class="decision-svg-nodo-decision" aria-label="Nodo de decisión: elegir pedido">
            <rect x="30" y="196" width="28" height="28" rx="5"/>
            <text x="44" y="210">D</text>
          </g>
          ${resultado.filas.map((fila, indiceFila) => {
            const centro = 78 + indiceFila * 132;
            const recomendada = fila.cantidad === pedidoRecomendado;
            return `
              <g class="decision-svg-alternativa${recomendada ? ' recomendada' : ''}">
                <path class="decision-svg-rama" d="M112 ${centro} H140 M320 ${centro} H346 M374 ${centro} H402 M402 ${centro - 36} V${centro + 36}"/>
                ${fila.pagos.map((pago, indiceEscenario) => {
                  const y = centro + (indiceEscenario - 1) * 36;
                  return `<path class="decision-svg-rama" d="M402 ${y} H454"/>`;
                }).join('')}
                <rect class="decision-svg-accion" x="140" y="${centro - 24}" width="180" height="48" rx="9"/>
                <text class="decision-svg-accion-texto" x="230" y="${centro - 4}">${esc(fila.nombre)} · ${fmtNum(fila.cantidad)} u</text>
                <text class="decision-svg-vme-texto" x="230" y="${centro + 13}">VME: ${fmtBs(fila.vme)}</text>
                <text class="decision-svg-etiqueta-nodo" x="360" y="${centro - 22}">Demanda</text>
                <circle class="decision-svg-nodo-azar" cx="360" cy="${centro}" r="14"/>
                <text class="decision-svg-signo-azar" x="360" y="${centro + 5}">?</text>
                ${fila.pagos.map((pago, indiceEscenario) => {
                  const escenario = resultado.escenarios[indiceEscenario];
                  const y = centro + (indiceEscenario - 1) * 36;
                  const aporteVme = pago.resultado_caja * escenario.probabilidad / 100;
                  return `
                    <rect class="decision-svg-hoja" x="454" y="${y - 17}" width="350" height="34" rx="7"/>
                    <text class="decision-svg-hoja-texto" x="466" y="${y - 2}">
                      <tspan x="466" dy="0">Demanda ${esc(escenario.nombre.toLowerCase())} · ${fmtNum(escenario.probabilidad)}%: ${fmtBs(pago.resultado_caja)}</tspan>
                      <tspan class="decision-svg-aporte-vme" x="466" dy="13">Aporte al VME: ${fmtBs(aporteVme)}</tspan>
                    </text>`;
                }).join('')}
              </g>`;
          }).join('')}
        </svg>
      </div>
      <div class="decision-arbol-leyenda">
        <span><i class="decision-leyenda-decision"></i>Decisión de pedido</span>
        <span><i class="decision-leyenda-azar"></i>Demanda incierta</span>
        <span><i class="decision-leyenda-recomendada"></i>Alternativa recomendada</span>
      </div>
    </section>` : '';
  const contenidoAdicional = `${tablaArrepentimientos}${arbol}`;
  document.getElementById('resultadoDecisiones').innerHTML = contenidoAdicional
    ? `<div class="card decision-resultado">
        <div class="card-header">
          <div>
            <h2>Detalle para ${esc(producto.nombre)}</h2>
            <p class="sub">${resultado.horizonte_dias} días · stock actual: ${fmtNum(producto.stock_actual)} u · costo unitario: ${fmtBs(producto.costo_unitario)} · precio de venta: ${fmtBs(producto.precio_venta)}</p>
          </div>
        </div>
        ${contenidoAdicional}
      </div>`
    : '';
}