/* ============================================================
   Acerca del proyecto — objetivo, modelos, fórmulas e integrantes
   (los datos del grupo se editan en public/js/proyecto.js)
   ============================================================ */

const MODELOS_INVENTARIO = [
  {
    titulo: 'EOQ básico (lote económico)',
    texto: 'Demanda constante, reposición instantánea y sin faltantes.',
    formulas: [
      L`Q^* = \sqrt{\dfrac{2dK}{h}}, \qquad h = i\,c`,
      L`N = \dfrac{d}{Q^*}, \qquad T = \dfrac{Q^*}{d}\cdot 365`,
      L`R = \dfrac{d}{365}\,L`,
      L`CT = d\,c + \dfrac{d}{Q}K + \dfrac{hQ}{2}`,
    ],
  },
  {
    titulo: 'EOQ con faltantes planeados',
    texto: 'Se permite inventario negativo con un costo p por unidad faltante y por año.',
    formulas: [
      L`Q^* = \sqrt{\dfrac{2dK}{h}}\sqrt{\dfrac{p+h}{p}}`,
      L`S^* = \sqrt{\dfrac{2dK}{h}}\sqrt{\dfrac{p}{p+h}}`,
      L`CT = d\,c + \dfrac{dK}{Q} + \dfrac{hS^2}{2Q} + \dfrac{p\,(Q-S)^2}{2Q}`,
    ],
  },
  {
    titulo: 'EOQ con producción gradual',
    texto: 'El lote llega a una tasa r mientras se consume a la tasa d (r > d).',
    formulas: [
      L`Q^* = \sqrt{\dfrac{2dK}{h\left(1-\frac{d}{r}\right)}}`,
      L`I_{max} = Q\left(1-\dfrac{d}{r}\right)`,
      L`CT = d\,c + \dfrac{dK}{Q} + \dfrac{h\,I_{max}}{2}`,
    ],
  },
  {
    titulo: 'Descuentos por cantidad',
    texto: 'Se calcula Q para cada precio, se ajusta a su rango y se elige el de menor costo total.',
    formulas: [
      L`Q_j = \sqrt{\dfrac{2dK}{i\,c_j}}`,
      L`CT_j = d\,c_j + \dfrac{d}{Q_j}K + \dfrac{i\,c_j\,Q_j}{2}`,
    ],
  },
];

const MODELOS_COLAS = [
  {
    titulo: 'M/M/1',
    texto: 'Una caja, capacidad ilimitada. Estable si ρ < 1.',
    formulas: [
      L`\rho = \dfrac{\lambda}{\mu}, \qquad P_0 = 1-\rho, \qquad P_n = (1-\rho)\rho^n`,
      L`L = \dfrac{\lambda}{\mu-\lambda}, \qquad L_q = \dfrac{\lambda^2}{\mu(\mu-\lambda)}`,
      L`W = \dfrac{1}{\mu-\lambda}, \qquad W_q = \dfrac{\lambda}{\mu(\mu-\lambda)}`,
    ],
  },
  {
    titulo: 'M/M/s',
    texto: 's cajas en paralelo con una sola fila. Estable si ρ < 1.',
    formulas: [
      L`\rho = \dfrac{\lambda}{s\mu}`,
      L`P_0 = \left[\sum_{n=0}^{s-1}\dfrac{(\lambda/\mu)^n}{n!} + \dfrac{(\lambda/\mu)^s}{s!\,(1-\rho)}\right]^{-1}`,
      L`L_q = \dfrac{P_0\,(\lambda/\mu)^s\,\rho}{s!\,(1-\rho)^2}, \qquad L = L_q + \dfrac{\lambda}{\mu}`,
      L`W_q = \dfrac{L_q}{\lambda}, \qquad W = W_q + \dfrac{1}{\mu}`,
    ],
  },
  {
    titulo: 'M/M/1/K',
    texto: 'Una caja y como máximo K clientes; si está lleno, el cliente se va.',
    formulas: [
      L`P_0 = \dfrac{1-\rho}{1-\rho^{K+1}}, \qquad P_n = P_0\,\rho^n`,
      L`L = \dfrac{\rho}{1-\rho} - \dfrac{(K+1)\rho^{K+1}}{1-\rho^{K+1}}`,
      L`L_q = L-(1-P_0), \qquad \bar\lambda = \lambda(1-P_K)`,
      L`W = \dfrac{L}{\bar\lambda}, \qquad W_q = \dfrac{L_q}{\bar\lambda}`,
    ],
  },
  {
    titulo: 'M/M/s/K',
    texto: 's cajas y capacidad K: se calcula cada Pₙ y se normaliza para que sumen 1.',
    formulas: [
      L`P_n = \begin{cases} \dfrac{(\lambda/\mu)^n}{n!}P_0 & n \le s \\[6pt] \dfrac{(\lambda/\mu)^n}{s!\,s^{\,n-s}}P_0 & s < n \le K \end{cases}`,
      L`L = \sum_{n=0}^{K} n P_n, \qquad L_q = \sum_{n=s+1}^{K}(n-s)P_n`,
      L`\bar\lambda = \lambda(1-P_K), \qquad W = \dfrac{L}{\bar\lambda}, \qquad W_q = \dfrac{L_q}{\bar\lambda}`,
    ],
  },
];

const NOTACION = [
  ['d', 'Demanda anual (u/año)'], ['K', 'Costo por pedido (Bs)'], ['c', 'Costo unitario (Bs)'],
  ['i', 'Porcentaje anual de mantener'], ['h = ic', 'Costo de mantener (Bs/u·año)'], ['L', 'Tiempo de entrega (días)'],
  ['p', 'Costo de faltante (Bs/u·año)'], ['r', 'Tasa de producción (u/año)'], ['\\lambda', 'Tasa de llegadas (clientes/h)'],
  ['\\mu', 'Tasa de servicio por caja (clientes/h)'], ['s', 'Número de cajas'], ['K', 'Capacidad máxima del sistema'],
];

const iniciales = (nombre) => nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

function tarjetaModelo(m) {
  return `
    <div class="card modelo-formula">
      <h3>${m.titulo}</h3>
      <p>${m.texto}</p>
      ${m.formulas.map((f) => formulaVisible(f)).join('')}
    </div>`;
}

vistas.acerca = async function () {
  const P = PROYECTO;
  $contenido.innerHTML = `
    <section class="hero-acerca" id="acercaHero">
      <span class="etiqueta">${ico('graduation-cap')} ${esc(P.materia)} · ${esc(P.gestion)}</span>
      <h2>${esc(P.titulo)}</h2>
      <p>Sistema web que integra la <strong>Teoría de Inventarios</strong> y la <strong>Teoría de Colas</strong>
        para apoyar las decisiones de compra y de atención en caja de un minimarket boliviano, usando datos reales de ventas.</p>
      <div class="hero-meta">
        <span>${ico('school')} ${esc(P.universidad)}</span>
        <span>${ico('book-open')} ${esc(P.carrera)}</span>
        <span>${ico('user-round')} Docente: ${esc(P.docente)}</span>
        <span>${ico('users')} ${esc(P.grupo)}</span>
      </div>
    </section>

    <div class="grid grid-2">
      <div class="card" id="acercaObjetivos">
        <h2 class="icono-titulo"><span class="ico">${ico('target')}</span> Objetivo general</h2>
        <p>Desarrollar un sistema de gestión que, a partir de las ventas registradas, determine la política óptima de
          inventario de cada producto y el número óptimo de cajas para minimizar los costos de operación y el tiempo de espera de los clientes.</p>
        <h2 class="icono-titulo seccion"><span class="ico verde">${ico('list-checks')}</span> Objetivos específicos</h2>
        <ul class="lista-objetivos">
          <li>${ico('check-circle-2')} Calcular el lote económico, el punto de reorden y el costo total anual de cada producto.</li>
          <li>${ico('check-circle-2')} Evaluar modelos con faltantes, producción gradual y descuentos por cantidad.</li>
          <li>${ico('check-circle-2')} Estimar la demanda anual y la tasa de llegadas λ con el historial de ventas.</li>
          <li>${ico('check-circle-2')} Analizar las cajas como sistemas M/M/s y M/M/s/K y recomendar el número de cajas.</li>
          <li>${ico('check-circle-2')} Comparar la política EOQ con la política actual de compras y cuantificar el ahorro.</li>
        </ul>
      </div>

      <div class="card" id="acercaConexion">
        <h2 class="icono-titulo"><span class="ico violeta">${ico('workflow')}</span> Cómo se conectan los módulos</h2>
        <ul class="lista-objetivos">
          <li>${ico('shopping-cart')} <span><strong>Caja / Ventas</strong> registra cada venta y descuenta el stock.</span></li>
          <li>${ico('package')} <span>Las ventas de los últimos 30 días dan la <strong>demanda real d</strong>, que alimenta el EOQ y el punto de reorden.</span></li>
          <li>${ico('users')} <span>Las ventas por hora dan la <strong>tasa de llegadas λ</strong>, que alimenta el modelo de colas.</span></li>
          <li>${ico('layout-dashboard')} <span>El <strong>Dashboard</strong> resume alertas de reposición, ahorro EOQ y cajas recomendadas en la hora pico.</span></li>
        </ul>
        <h2 class="icono-titulo seccion"><span class="ico">${ico('sigma')}</span> Notación (Hillier-Lieberman)</h2>
        <div class="notacion">
          ${NOTACION.map(([s, d]) => `<div><span class="tex-inline" data-tex="${esc(s)}"></span><span>${d}</span></div>`).join('')}
        </div>
      </div>
    </div>

    <h2 class="titulo-seccion icono-titulo"><span class="ico">${ico('package')}</span> Teoría de Inventarios</h2>
    <div class="grid grid-modelos" id="acercaInventarios">${MODELOS_INVENTARIO.map(tarjetaModelo).join('')}</div>

    <h2 class="titulo-seccion icono-titulo"><span class="ico verde">${ico('users')}</span> Teoría de Colas</h2>
    <div class="grid grid-modelos" id="acercaColas">${MODELOS_COLAS.map(tarjetaModelo).join('')}</div>

    <div class="card seccion" id="acercaOptimizacion">
      <h2 class="icono-titulo"><span class="ico violeta">${ico('scale')}</span> Optimización del número de cajas</h2>
      <p class="sub" style="margin-top:0">Se evalúa s = 1, …, 6 y se elige la configuración estable de menor costo total por hora.</p>
      ${formulaVisible(L`CT(s) = s\,C_s + L(s)\,C_w`, null,
        'C<sub>s</sub>: costo de un cajero por hora · C<sub>w</sub>: costo de espera de un cliente por hora · L(s): clientes promedio en el sistema con s cajas.')}
    </div>

    <div class="grid grid-2 seccion">
      <div class="card" id="acercaEquipo">
        <h2 class="icono-titulo"><span class="ico">${ico('users-round')}</span> Integrantes del grupo</h2>
        <div class="integrantes">
          ${P.integrantes.map((p) => `
            <div class="integrante">
              <span class="avatar">${esc(iniciales(p.nombre))}</span>
              <div><strong>${esc(p.nombre)}</strong><span>${esc(p.rol || '')}</span></div>
            </div>`).join('')}
        </div>
      </div>
      <div class="card">
        <h2 class="icono-titulo"><span class="ico verde">${ico('cpu')}</span> Tecnologías</h2>
        <div class="tecnologias">
          ${['Node.js', 'Express', 'SQLite (better-sqlite3)', 'HTML · CSS · JavaScript', 'Chart.js', 'KaTeX', 'Lucide', 'Inter']
            .map((t) => `<span class="badge">${t}</span>`).join('')}
        </div>
        <p class="formula-nota" style="margin-top:14px">Las contraseñas se guardan con hash <strong>scrypt</strong> y sal aleatoria;
          las sesiones usan una cookie <em>httpOnly</em>. Todas las librerías se sirven localmente, así que el sistema funciona sin internet.</p>
      </div>
    </div>`;
  renderTex($contenido);
};
