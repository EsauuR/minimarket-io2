/* ============================================================
   Módulo Caja / Ventas — conecta Inventarios con Colas
   ============================================================ */

const caja = {
  tab: 'pos',
  productos: [],
  posProducto: null,
  carrito: [],
  filtros: { desde: '', hasta: '', producto_id: '' },
  dias: 30,                                // período de observación (demanda y λ)
  horaSel: null,                           // hora seleccionada en el gráfico de λ
};

// [id, texto en modo académico, ícono, texto en modo simple]
const TABS_CAJA = [
  ['pos', 'Punto de venta', 'scan-barcode'],
  ['historial', 'Historial', 'history'],
  ['demanda', 'Demanda real', 'trending-up', 'Ventas al año'],
  ['llegadas', 'Llegadas λ', 'clock', 'Clientes por hora'],
];

const franja = (h) => `${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00`;

vistas.caja = async function () {
  const sub = location.hash.split('/')[2];
  if (TABS_CAJA.some(([id]) => id === sub)) caja.tab = sub;

  $contenido.innerHTML = `
    <div class="tabs" role="tablist">
      ${TABS_CAJA.map(([id, txt, icono, simple]) => `<button class="tab" data-tab="${id}" role="tab">${ico(icono)} ${S(simple || txt, txt)}</button>`).join('')}
    </div>
    <div id="cajaPanel"></div>`;
  $contenido.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
    caja.tab = b.dataset.tab;
    history.replaceState(null, '', `#/caja/${caja.tab}`);
    renderTabCaja();
  }));
  await renderTabCaja();
};

async function renderTabCaja() {
  $contenido.querySelectorAll('.tab').forEach((b) => b.classList.toggle('activo', b.dataset.tab === caja.tab));
  limpiarGraficos();
  const panel = document.getElementById('cajaPanel');
  panel.innerHTML = '<div class="cargando">Cargando…</div>';
  try {
    await { pos: tabPos, historial: tabHistorial, demanda: tabDemanda, llegadas: tabLlegadas }[caja.tab](panel);
  } catch (err) {
    console.error(err);
    panel.innerHTML = `<div class="aviso aviso-peligro">${ico('alert-triangle')} <div>${esc(err.message)}</div></div>`;
  }
}

function selectorDias(id) {
  return `
    <label class="check">Período:
      <select id="${id}" class="select">
        ${[7, 14, 30, 60, 90].map((n) => `<option value="${n}" ${n === caja.dias ? 'selected' : ''}>últimos ${n} días</option>`).join('')}
      </select>
    </label>`;
}

const textoPeriodo = (r) =>
  `Del ${fmtFecha(r.desde)} al ${fmtFecha(r.hasta)} (${r.dias} días completos; se excluye hoy porque el día aún no termina).`;

function fmtFecha(iso) {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/* ============================================================
   1. Punto de venta con carrito
   Una venta (carrito completo) = un cliente atendido en caja.
   ============================================================ */

const enCarrito = (id) => caja.carrito.find((linea) => linea.producto_id === id)?.cantidad || 0;

async function tabPos(panel) {
  const [productos, hoy] = await Promise.all([api('/inventarios'), api('/ventas/hoy')]);
  caja.productos = productos;
  // Quita del carrito lo que ya no existe y ajusta a lo que hay en stock
  caja.carrito = caja.carrito.filter((linea) => productos.some((p) => p.id === linea.producto_id && p.stock_vendible > 0));
  caja.carrito.forEach((linea) => {
    const p = productos.find((x) => x.id === linea.producto_id);
    if (linea.cantidad > p.stock_vendible) linea.cantidad = p.stock_vendible;
  });

  panel.innerHTML = `
    <div class="grid grid-pos">
      <form class="card" id="formVenta" novalidate>
        <h2>Nuevo ticket</h2>
        <p class="sub">Agrega uno o varios productos. El ticket completo cuenta como un cliente atendido en caja.</p>

        <label class="campo">
          <span>Producto</span>
          <select name="producto_id" id="posProducto" class="select select-ancho">
            ${productos.map((p) => `<option value="${p.id}" ${p.id === caja.posProducto ? 'selected' : ''}
                ${p.stock_vendible === 0 ? 'disabled' : ''}>${esc(p.nombre)} — disponible ${fmtNum(p.stock_vendible)}${p.stock_vendible === 0 ? ' (sin stock vendible)' : ''}</option>`).join('')}
          </select>
          <small class="error" data-error="producto_id"></small>
        </label>

        <div id="posInfo"></div>

        <label class="campo">
          <span>Cantidad</span>
          <div class="stepper">
            <button type="button" class="btn" data-paso="-1" aria-label="Restar uno">−</button>
            <input name="cantidad" id="posCantidad" type="number" min="1" step="1" value="1" inputmode="numeric" />
            <button type="button" class="btn" data-paso="1" aria-label="Sumar uno">+</button>
          </div>
          <small class="error" data-error="cantidad"></small>
        </label>

        <button type="button" class="btn" id="btnAgregarLinea">${ico('plus')} Agregar al ticket</button>
        <div id="posCarrito"></div>
        <div class="pos-total"><span>Total del ticket</span><strong id="posImporte">${fmtBs(0)}</strong></div>
        <button type="submit" class="btn btn-primario btn-grande" id="btnVender" disabled>${ico('check')} Registrar venta</button>
        <div id="posAviso"></div>
      </form>

      <div class="card">
        <div class="card-header">
          <div><h2>Tickets de hoy</h2><p class="sub" id="hoyResumen"></p></div>
        </div>
        <div id="listaHoy"></div>
      </div>
    </div>

    `;

  const $sel = document.getElementById('posProducto');
  const $cant = document.getElementById('posCantidad');
  const posAviso = document.getElementById('posAviso');

  const mostrarAvisoCarrito = (mensaje) => {
    posAviso.innerHTML = `<div class="aviso aviso-peligro aviso-compacto">${ico('alert-triangle')} <div>${esc(mensaje)}</div></div>`;
  };

  const renderCarrito = () => {
    const total = caja.carrito.reduce((suma, linea) => {
      const producto = caja.productos.find((p) => p.id === linea.producto_id);
      return suma + (producto ? producto.precio_venta * linea.cantidad : 0);
    }, 0);
    document.getElementById('posImporte').textContent = fmtBs(total);
    document.getElementById('btnVender').disabled = caja.carrito.length === 0;
    document.getElementById('posCarrito').innerHTML = caja.carrito.length ? `
      <div class="tabla-wrap">
        <table class="tabla-carrito">
          <thead><tr><th>Producto</th><th class="num">Cant.</th><th class="num">Precio</th><th class="num">Subtotal</th><th class="acciones"></th></tr></thead>
          <tbody>${caja.carrito.map((linea) => {
            const producto = caja.productos.find((p) => p.id === linea.producto_id);
            if (!producto) return '';
            return `<tr>
              <td>${esc(producto.nombre)}</td>
              <td class="num">${fmtNum(linea.cantidad)}</td>
              <td class="num">${fmtBs(producto.precio_venta)}</td>
              <td class="num">${fmtBs(producto.precio_venta * linea.cantidad)}</td>
              <td class="acciones"><button type="button" class="btn-icono peligro" data-quitar-producto="${producto.id}" aria-label="Quitar ${esc(producto.nombre)}" title="Quitar">${ico('x')}</button></td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      </div>` : '<p class="formula-nota">Todavía no hay productos en el ticket.</p>';
  };

  const actualizarInfo = () => {
    const p = caja.productos.find((x) => x.id === Number($sel.value));
    caja.posProducto = p?.id ?? null;
    const agregado = caja.carrito.find((linea) => linea.producto_id === p?.id)?.cantidad || 0;
    const disponible = p ? Math.max(0, p.stock_vendible - agregado) : 0;
    document.getElementById('posInfo').innerHTML = p ? `
      <div class="pos-info">
        <div><span>Stock</span><strong>${fmtNum(p.stock_actual)} u</strong></div>
        ${p.stock_vencido ? `<div class="texto-peligro"><span>Vencido · no vendible</span><strong>${fmtNum(p.stock_vencido)} u</strong></div>` : ''}
        ${p.stock_sin_fecha ? `<div><span>Sin fecha registrada</span><strong>${fmtNum(p.stock_sin_fecha)} u</strong></div>` : ''}
        <div><span>Disponible para agregar</span><strong>${fmtNum(disponible)} u</strong></div>
        <div><span>Punto de reorden R</span><strong>${fmt(p.eoq.R, 1)} u</strong></div>
        <div><span>Precio de venta</span><strong>${fmtBs(p.precio_venta)}</strong></div>
        <div><span>Estado</span>${badgeEstado(p)}</div>
      </div>` : '';
    if (p?.stock_sin_fecha) {
      document.getElementById('posInfo').innerHTML += `<div class="aviso aviso-info aviso-compacto">${ico('info')}
        <div>${fmtNum(p.stock_sin_fecha)} unidad(es) no tienen fecha registrada; confirma su estado antes de venderlas.</div></div>`;
    }
    $cant.max = p ? disponible : '';
    document.getElementById('btnAgregarLinea').disabled = !p || disponible < 1;
  };

  $sel.addEventListener('change', () => { limpiarErroresForm(panel); posAviso.innerHTML = ''; actualizarInfo(); });
  $cant.addEventListener('input', () => { limpiarErroresForm(panel); posAviso.innerHTML = ''; actualizarInfo(); });
  panel.querySelectorAll('[data-paso]').forEach((b) => b.addEventListener('click', () => {
    $cant.value = Math.max(1, (parseInt($cant.value, 10) || 0) + Number(b.dataset.paso));
    actualizarInfo();
  }));

  document.getElementById('btnAgregarLinea').addEventListener('click', () => {
    limpiarErroresForm(panel);
    posAviso.innerHTML = '';
    const p = caja.productos.find((x) => x.id === Number($sel.value));
    const cantidad = Number($cant.value);
    if (!p) return mostrarErrorCampo(panel, 'producto_id', 'Selecciona un producto.');
    if (!Number.isInteger(cantidad) || cantidad < 1) {
      return mostrarErrorCampo(panel, 'cantidad', 'La cantidad debe ser un entero mayor o igual a 1.');
    }

    const existente = caja.carrito.find((linea) => linea.producto_id === p.id);
    const cantidadActual = existente?.cantidad || 0;
    if (cantidadActual + cantidad > p.stock_vendible) {
      return mostrarAvisoCarrito(`Stock vendible insuficiente para ${p.nombre}: quedan ${p.stock_vendible - cantidadActual} unidad(es) disponibles.`);
    }
    if (existente) existente.cantidad += cantidad;
    else caja.carrito.push({ producto_id: p.id, cantidad });
    $cant.value = 1;
    renderCarrito();
    actualizarInfo();
  });

  document.getElementById('posCarrito').addEventListener('click', (evento) => {
    const boton = evento.target.closest('[data-quitar-producto]');
    if (!boton) return;
    caja.carrito = caja.carrito.filter((linea) => linea.producto_id !== Number(boton.dataset.quitarProducto));
    posAviso.innerHTML = '';
    renderCarrito();
    actualizarInfo();
  });

  document.getElementById('formVenta').addEventListener('submit', async (e) => {
    e.preventDefault();
    limpiarErroresForm(panel);
    posAviso.innerHTML = '';
    if (!caja.carrito.length) return mostrarAvisoCarrito('Agrega al menos un producto antes de registrar el ticket.');
    for (const linea of caja.carrito) {
      const producto = caja.productos.find((p) => p.id === linea.producto_id);
      if (!producto || linea.cantidad > producto.stock_vendible) {
        return mostrarAvisoCarrito(`Stock vendible insuficiente para ${producto?.nombre || 'un producto del ticket'}. Revisa la cantidad y vuelve a intentar.`);
      }
    }

    if (modoPractica.activo) {
      const now = new Date();
      const dos = (n) => String(n).padStart(2, '0');
      const items = caja.carrito.map((linea) => {
        const producto = caja.productos.find((p) => p.id === linea.producto_id);
        const subtotal = Math.round(producto.precio_venta * linea.cantidad * 100) / 100;
        return {
          producto: producto.nombre,
          cantidad: linea.cantidad,
          precio_unitario: producto.precio_venta,
          subtotal,
          ganancia: Math.round((producto.precio_venta - producto.costo_unitario) * linea.cantidad * 100) / 100,
        };
      });
      caja.carrito = [];
      modoPractica.eventos.add('venta');
      renderCarrito();
      actualizarInfo();
      mostrarComprobante({
        id: 'PRÁCTICA',
        practica: true,
        fecha_hora: `${now.getFullYear()}-${dos(now.getMonth() + 1)}-${dos(now.getDate())} ${dos(now.getHours())}:${dos(now.getMinutes())}:00`,
        items,
        unidades: items.reduce((total, item) => total + item.cantidad, 0),
        total: items.reduce((total, item) => total + item.subtotal, 0),
        ganancia: items.reduce((total, item) => total + item.ganancia, 0),
      });
      return;
    }

    const btn = document.getElementById('btnVender');
    btn.disabled = true;
    try {
      const r = await api('/ventas', {
        method: 'POST',
        body: { lineas: caja.carrito.map((linea) => ({ ...linea })) },
      });
      toast(`Ticket #${r.ticket.id} registrado: ${r.ticket.lineas.length} producto(s)`);
      r.productos.forEach((actualizado) => {
        const producto = caja.productos.find((p) => p.id === actualizado.id);
        if (producto) Object.assign(producto, actualizado);
      });
      caja.carrito = [];
      caja.posProducto = (caja.productos.find((p) => p.stock_vendible > 0) || caja.productos[0])?.id ?? null;
      $sel.innerHTML = caja.productos.map((producto) => `<option value="${producto.id}" ${producto.id === caja.posProducto ? 'selected' : ''}
        ${producto.stock_vendible === 0 ? 'disabled' : ''}>${esc(producto.nombre)} — disponible ${fmtNum(producto.stock_vendible)}${producto.stock_vendible === 0 ? ' (sin stock vendible)' : ''}</option>`).join('');
      $cant.value = 1;
      renderCarrito();
      actualizarInfo();
      avisosTrasVenta(r.productos);
      renderHoy(await api('/ventas/hoy'));
    } catch (err) {
      mostrarAvisoCarrito(err.message);
    } finally {
      btn.disabled = caja.carrito.length === 0;
    }
  });

  renderCarrito();
  actualizarInfo();
  renderHoy(hoy);
}

function productosFiltrados() {
  const q = caja.busqueda.trim().toLocaleLowerCase('es')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const norm = (t) => t.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return caja.productos.filter((p) => !q || norm(p.nombre).includes(q) || norm(p.categoria).includes(q));
}

function renderListaPos() {
  const lista = productosFiltrados();
  const $lista = document.getElementById('posLista');
  if (!$lista) return;
  $lista.innerHTML = lista.length ? lista.map((p) => {
    const disponible = p.stock_actual - enCarrito(p.id);
    return `
      <li>
        <button type="button" class="pos-item" data-agregar="${p.id}" ${disponible <= 0 ? 'disabled' : ''}
                aria-label="Agregar ${esc(p.nombre)} al carrito">
          <span class="pos-item-info">
            <strong>${esc(p.nombre)}</strong>
            <small>${esc(p.categoria)} · ${p.stock_actual === 0 ? '<span class="texto-peligro">agotado</span>'
              : `quedan ${fmtNum(p.stock_actual)}`}${enCarrito(p.id) ? ` · ${enCarrito(p.id)} en el carrito` : ''}</small>
          </span>
          <span class="pos-item-precio">${fmtBs(p.precio_venta)}</span>
          <span class="pos-item-mas">${ico('plus')}</span>
        </button>
      </li>`;
  }).join('') : `<li>${estadoVacio({ icono: 'search-x', titulo: 'No se encontró ningún producto',
    texto: `No hay productos que coincidan con «${esc(caja.busqueda)}».` })}</li>`;
  $lista.querySelectorAll('[data-agregar]').forEach((b) => b.addEventListener('click', () => agregarAlCarrito(Number(b.dataset.agregar))));
}

function agregarAlCarrito(id, n = 1) {
  const p = caja.productos.find((x) => x.id === id);
  if (!p) return;
  const nueva = enCarrito(id) + n;
  if (nueva > p.stock_actual) {
    toast(`Solo quedan ${p.stock_actual} unidad(es) de ${p.nombre}`, 'error');
    return;
  }
  if (nueva <= 0) caja.carrito.delete(id); else caja.carrito.set(id, nueva);
  renderCarrito();
  renderListaPos();
}

function fijarCantidad(id, valor) {
  const p = caja.productos.find((x) => x.id === id);
  const n = valor === '' ? NaN : Number(valor);
  if (!Number.isInteger(n) || n < 1) {
    toast('La cantidad debe ser un número entero de 1 o más. Para sacarlo, usa la X.', 'error');
  } else if (n > p.stock_actual) {
    toast(`Solo quedan ${p.stock_actual} unidad(es) de ${p.nombre}`, 'error');
    caja.carrito.set(id, p.stock_actual);
  } else {
    caja.carrito.set(id, n);
  }
  renderCarrito();
  renderListaPos();
}

function totalesCarrito() {
  let total = 0, ganancia = 0, unidades = 0;
  for (const [id, cant] of caja.carrito) {
    const p = caja.productos.find((x) => x.id === id);
    total += cant * p.precio_venta;
    ganancia += cant * (p.precio_venta - p.costo_unitario);
    unidades += cant;
  }
  return { total, ganancia, unidades };
}

function renderCarrito() {
  const cont = document.getElementById('carrito');
  if (!cont) return;
  const lineas = [...caja.carrito].map(([id, cant]) => ({ p: caja.productos.find((x) => x.id === id), cant }));
  const t = totalesCarrito();

  cont.innerHTML = `
    <div class="card-header">
      <div>
        <h2>${ico('shopping-cart')} Venta actual</h2>
        <p class="sub">${S('Toda la venta cuenta como un cliente atendido.', 'Una venta (carrito) = un cliente para el cálculo de llegadas λ.')}</p>
      </div>
      ${lineas.length ? `<button type="button" class="btn btn-chico btn-fantasma" id="btnVaciar">${ico('trash-2')} Vaciar</button>` : ''}
    </div>
    ${lineas.length ? `
    <ul class="carrito-lista">
      ${lineas.map(({ p, cant }) => `
        <li class="carrito-item">
          <div class="carrito-nombre">
            <strong>${esc(p.nombre)}</strong>
            <small>${fmtBs(p.precio_venta)} c/u</small>
          </div>
          <div class="stepper stepper-chico">
            <button type="button" class="btn" data-menos="${p.id}" aria-label="Uno menos de ${esc(p.nombre)}">−</button>
            <input type="number" min="1" max="${p.stock_actual}" step="1" inputmode="numeric" value="${cant}"
                   data-cant="${p.id}" aria-label="Cantidad de ${esc(p.nombre)}" />
            <button type="button" class="btn" data-mas="${p.id}" aria-label="Uno más de ${esc(p.nombre)}" ${cant >= p.stock_actual ? 'disabled' : ''}>+</button>
          </div>
          <strong class="carrito-subtotal">${fmtBs(cant * p.precio_venta)}</strong>
          <button type="button" class="btn-icono peligro" data-quitar="${p.id}" aria-label="Quitar ${esc(p.nombre)}" title="Quitar">${ico('x')}</button>
        </li>`).join('')}
    </ul>
    <div class="carrito-totales">
      <div><span>${fmtNum(t.unidades)} unidad${t.unidades === 1 ? '' : 'es'}</span><span>Ganancia ${ayuda('ganancia')} <strong class="texto-ok">${fmtBs(t.ganancia)}</strong></span></div>
      <div class="carrito-total"><span>Total a cobrar</span><strong>${fmtBs(t.total)}</strong></div>
    </div>
    <button type="button" class="btn btn-primario btn-grande btn-bloque" id="btnCobrar">${ico('check')} Cobrar ${fmtBs(t.total)}</button>`
    : estadoVacio({ icono: 'shopping-cart', titulo: 'El carrito está vacío', texto: 'Toca un producto de la lista para agregarlo.' })}`;

  cont.querySelectorAll('[data-mas]').forEach((b) => b.addEventListener('click', () => agregarAlCarrito(Number(b.dataset.mas))));
  cont.querySelectorAll('[data-menos]').forEach((b) => b.addEventListener('click', () => agregarAlCarrito(Number(b.dataset.menos), -1)));
  cont.querySelectorAll('[data-quitar]').forEach((b) => b.addEventListener('click', () => {
    caja.carrito.delete(Number(b.dataset.quitar));
    renderCarrito();
    renderListaPos();
  }));
  cont.querySelectorAll('[data-cant]').forEach((i) => i.addEventListener('change', () => fijarCantidad(Number(i.dataset.cant), i.value)));
  document.getElementById('btnVaciar')?.addEventListener('click', async () => {
    const ok = await confirmar({ titulo: 'Vaciar el carrito', mensaje: '<p>¿Quitar todos los productos de la venta actual?</p>', textoOk: 'Vaciar', peligro: true, icono: 'trash-2' });
    if (!ok) return;
    caja.carrito.clear();
    renderCarrito();
    renderListaPos();
  });
  document.getElementById('btnCobrar')?.addEventListener('click', cobrar);
}

async function cobrar() {
  const btn = document.getElementById('btnCobrar');
  const items = [...caja.carrito].map(([producto_id, cantidad]) => ({ producto_id, cantidad }));
  if (!items.length) return toast('Agrega al menos un producto a la venta', 'error');
  if (modoPractica.activo) return cobrarPractica();
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Registrando…';
  try {
    const r = await api('/ventas', { method: 'POST', body: { items } });
    caja.carrito.clear();
    // Stock, R y estado nuevos de los productos vendidos
    r.productos.forEach((np) => Object.assign(caja.productos.find((x) => x.id === np.id) || {}, np));
    renderCarrito();
    renderListaPos();
    avisosTrasVenta(r.productos);
    mostrarComprobante(r.venta);
    renderHoy(await api('/ventas/hoy'));
  } catch (err) {
    toast(err.message, 'error');
    // Si cambió el stock (otra caja vendió), se recarga la lista
    if (err.status === 400 || err.status === 404) {
      caja.productos = await api('/inventarios');
      renderListaPos();
      renderCarrito();
    } else if (btn.isConnected) {
      btn.disabled = false;
    }
  }
}

/** Venta de práctica: arma el comprobante en el navegador, sin guardar nada ni tocar el stock. */
function cobrarPractica() {
  const ahora = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const items = [...caja.carrito].map(([id, cantidad]) => {
    const p = caja.productos.find((x) => x.id === id);
    return {
      producto: p.nombre, cantidad, precio_unitario: p.precio_venta,
      subtotal: Math.round(cantidad * p.precio_venta * 100) / 100,
      ganancia: Math.round(cantidad * (p.precio_venta - p.costo_unitario) * 100) / 100,
    };
  });
  caja.carrito.clear();
  renderCarrito();
  renderListaPos();
  modoPractica.eventos.add('venta');
  mostrarComprobante({
    id: 'PRÁCTICA', practica: true,
    fecha_hora: `${ahora.getFullYear()}-${p2(ahora.getMonth() + 1)}-${p2(ahora.getDate())} ${p2(ahora.getHours())}:${p2(ahora.getMinutes())}:00`,
    items,
    unidades: items.reduce((s, i) => s + i.cantidad, 0),
    total: Math.round(items.reduce((s, i) => s + i.subtotal, 0) * 100) / 100,
    ganancia: Math.round(items.reduce((s, i) => s + i.ganancia, 0) * 100) / 100,
  });
}

/** Avisa qué productos llegaron a su punto de pedido con esta venta. */
function avisosTrasVenta(productos) {
  const cont = document.getElementById('posAviso');
  const bajos = productos.filter((p) => p.pedir_ya && !caja.productos.find((x) => x.id === p.id)?.pedido_pendiente);
  cont.innerHTML = bajos.length ? `
    <div class="aviso aviso-peligro seccion">${ico('alert-triangle')}
      <div>${bajos.map((p) => esSimple()
        ? `<strong>Pedir ya:</strong> ${esc(p.nombre)}: quedan ${fmtNum(p.stock_actual)}, pide ${fmtEntero(p.eoq.Q)} unidades.`
        : `<strong>PEDIR YA:</strong> ${esc(p.nombre)} quedó con ${fmtNum(p.stock_actual)} u ≤ R = ${fmt(p.eoq.R, 1)} u. Conviene pedir Q* ≈ ${fmtNum(Math.round(p.eoq.Q))} u.`).join('<br>')}
        <div class="acciones-fila sin-margen" style="margin-top:8px">
          ${bajos.map((p) => `<button class="btn btn-chico btn-primario" data-pedir="${p.id}">${ico('truck')} Registrar pedido de ${esc(p.nombre)}</button>`).join('')}
        </div>
      </div>
    </div>` : '';
  cont.querySelectorAll('[data-pedir]').forEach((b) => b.addEventListener('click', () => {
    const p = caja.productos.find((x) => x.id === Number(b.dataset.pedir));
    registrarPedido(p, () => { cont.innerHTML = ''; return api('/inventarios').then((l) => { caja.productos = l; }); });
  }));
}

/** Comprobante simple de la venta (se puede imprimir). */
function mostrarComprobante(v) {
  const m = abrirModal(`
    <div class="modal-header"><h3>${ico('receipt')} Venta registrada</h3>
      <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${ico('x')}</button></div>
    <div class="modal-body">
      ${v.practica ? aviso('<strong>Práctica:</strong> esta venta no se guardó y el stock no cambió.', 'info') : ''}
      <div class="comprobante" id="comprobante">
        <div class="comprobante-cabecera">
          <strong>Minimarket</strong>
          <span>Comprobante de venta N° ${v.id}</span>
          <span>${fmtFechaHora(v.fecha_hora)}</span>
        </div>
        <table class="comprobante-tabla">
          <thead><tr><th class="num">Cant.</th><th>Producto</th><th class="num">P. unit.</th><th class="num">Subtotal</th></tr></thead>
          <tbody>
            ${v.items.map((i) => `<tr><td class="num">${i.cantidad}</td><td>${esc(i.producto)}</td>
              <td class="num">${fmtBs(i.precio_unitario)}</td><td class="num">${fmtBs(i.subtotal)}</td></tr>`).join('')}
          </tbody>
        </table>
        <div class="comprobante-total"><span>TOTAL</span><strong>${fmtBs(v.total)}</strong></div>
        <p class="comprobante-pie">${fmtNum(v.unidades)} unidad${v.unidades === 1 ? '' : 'es'} · ¡Gracias por su compra!</p>
      </div>
      <p class="formula-nota no-imprimir">${ico('trending-up')} Ganancia de esta venta: <strong class="texto-ok">${fmtBs(v.ganancia)}</strong> (no aparece al imprimir).</p>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn" id="btnImprimir">${ico('printer')} Imprimir</button>
      <button type="button" class="btn btn-primario" data-cerrar>${ico('plus')} Nueva venta</button>
    </div>`);
  m.querySelector('#btnImprimir').addEventListener('click', () => window.print());
  m.querySelector('.modal-footer .btn-primario').focus();
}

async function verComprobante(id) {
  try { mostrarComprobante(await api(`/ventas/${id}`)); } catch (err) { toast(err.message, 'error'); }
}

function renderHoy({ ventas, resumen }) {
  document.getElementById('hoyResumen').innerHTML =
    `${fmtNum(resumen.transacciones)} cliente${resumen.transacciones === 1 ? '' : 's'} · ${fmtNum(resumen.unidades)} unidades ·
     vendido ${fmtBs(resumen.importe)} · ganancia <strong class="texto-ok">${fmtBs(resumen.ganancia)}</strong>`;
  document.getElementById('listaHoy').innerHTML = ventas.length ? `
    <div class="tabla-wrap">
      <table>
      <thead><tr><th>Ticket</th><th>Hora</th><th>Productos</th><th class="num">Unidades</th><th class="num">Total</th></tr></thead>
        <tbody>
          ${ventas.map((v) => `<tr data-venta="${v.id}">
          <td>#${v.id}</td><td>${v.fecha_hora.slice(11, 16)}</td><td>${lineasHtml(v.lineas)}</td>
          <td class="num">${fmtNum(v.unidades)}</td><td class="num">${fmtBs(v.importe)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
    ${resumen.transacciones > ventas.length ? `<p class="formula-nota">Mostrando las últimas ${ventas.length}.</p>` : ''}`
    : estadoVacio({ icono: 'receipt', titulo: 'Todavía no hay ventas hoy', texto: 'Agrega productos al carrito y cobra la primera venta.' });
  document.querySelectorAll('#listaHoy [data-venta]').forEach((tr) => tr.addEventListener('click', () => verComprobante(Number(tr.dataset.venta))));
}

/* ============================================================
   2. Historial con filtros
   ============================================================ */

async function tabHistorial(panel) {
  if (!caja.productos.length) caja.productos = await api('/inventarios');
  const f = caja.filtros;

  panel.innerHTML = `
    <form class="card filtros" id="formFiltros" novalidate>
      <label class="campo"><span>Desde</span><input type="date" name="desde" value="${esc(f.desde)}" /><small class="error" data-error="desde"></small></label>
      <label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${esc(f.hasta)}" /><small class="error" data-error="hasta"></small></label>
      <label class="campo"><span>Con el producto</span>
        <select name="producto_id" class="select select-ancho">
          <option value="">Todos los productos</option>
          ${caja.productos.map((p) => `<option value="${p.id}" ${String(p.id) === String(f.producto_id) ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}
        </select>
      </label>
      <div class="filtros-botones">
        <button type="submit" class="btn btn-primario">${ico('filter')} Filtrar</button>
        <button type="button" class="btn" id="btnLimpiar">Limpiar</button>
      </div>
    </form>
    <div id="resHistorial"></div>`;

  const form = document.getElementById('formFiltros');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    limpiarErroresForm(form);
    const d = Object.fromEntries(new FormData(form));
    if (d.desde && d.hasta && d.desde > d.hasta) return mostrarErrorCampo(form, 'hasta', 'La fecha «hasta» debe ser igual o posterior a «desde».');
    caja.filtros = d;
    cargarHistorial(panel);
  });
  document.getElementById('btnLimpiar').addEventListener('click', () => {
    caja.filtros = { desde: '', hasta: '', producto_id: '' };
    tabHistorial(panel);
  });
  await cargarHistorial(panel);
}

async function cargarHistorial(panel) {
  limpiarErroresForm(panel);
  const cont = document.getElementById('resHistorial');
  const qs = new URLSearchParams({ ...caja.filtros, limite: 500 });
  [...qs.keys()].forEach((k) => { if (!qs.get(k)) qs.delete(k); });

  let r;
  try { r = await api('/ventas?' + qs); } catch (err) {
    Object.entries(err.errores || {}).forEach(([k, m]) => mostrarErrorCampo(panel, k, m));
    cont.innerHTML = `<div class="aviso aviso-peligro">${ico('alert-triangle')} <div>${esc(err.message)}</div></div>`;
    return;
  }
  const { ventas, resumen } = r;

  cont.innerHTML = `
    <div class="grid grid-kpi">
      <div class="card kpi" style="--color:${COLOR.primario}"><span class="kpi-ico">${ico('users')}</span><span class="kpi-label">${S('Ventas (clientes)', 'Transacciones (clientes)')}</span><span class="kpi-valor">${fmtNum(resumen.transacciones)}</span></div>
      <div class="card kpi" style="--color:${COLOR.morado}"><span class="kpi-ico">${ico('package')}</span><span class="kpi-label">Unidades vendidas</span><span class="kpi-valor">${fmtNum(resumen.unidades)}</span></div>
      <div class="card kpi" style="--color:var(--warning)"><span class="kpi-ico">${ico('wallet')}</span><span class="kpi-label">Importe (precio de venta)</span><span class="kpi-valor">${fmtBs(resumen.importe)}</span></div>
      <div class="card kpi" style="--color:${COLOR.acento}"><span class="kpi-ico">${ico('trending-up')}</span><span class="kpi-label">Ganancia ${ayuda('ganancia')}</span><span class="kpi-valor">${fmtBs(resumen.ganancia)}</span></div>
    </div>
    <div class="card">
      <h2>Tickets</h2>
      <p class="sub">${resumen.transacciones > ventas.length
        ? `Mostrando las ${fmtNum(ventas.length)} más recientes de ${fmtNum(resumen.transacciones)}. Usa los filtros para acotar.`
        : `${fmtNum(ventas.length)} venta(s). Toca una para ver su comprobante.`}</p>
      ${ventas.length ? `
      <div class="tabla-wrap">
        <table>
          <thead><tr><th>Ticket</th><th>Fecha y hora</th><th>Productos</th><th class="num">Unidades</th><th class="num">Total</th><th class="num">Ganancia</th></tr></thead>
          <tbody>
            ${ventas.map((v) => `<tr data-venta="${v.id}">
                <td>#${v.id}</td><td>${fmtFechaHora(v.fecha_hora)}</td><td>${lineasHtml(v.lineas)}</td>
                <td class="num">${fmtNum(v.unidades)}</td><td class="num">${fmtBs(v.importe)}</td>
                <td class="num texto-ok">${fmtBs(v.ganancia)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>` : estadoVacio({ icono: 'search-x', titulo: 'Sin resultados', texto: 'No hay ventas con estos filtros. Prueba con otro rango de fechas o con otro producto.' })}
    </div>`;
  cont.querySelectorAll('[data-venta]').forEach((tr) => tr.addEventListener('click', () => verComprobante(Number(tr.dataset.venta))));
}

function lineasHtml(lineas) {
  return `<div class="ticket-lineas">${lineas.map((linea) => `
    <div class="ticket-linea">
      <span>${esc(linea.producto)} × ${fmtNum(linea.cantidad)} <small>(${fmtBs(linea.precio_unitario)} c/u)</small></span>
      <strong>${fmtBs(linea.importe)}</strong>
    </div>`).join('')}</div>`;
}

/* ============================================================
   3. Demanda real → actualizar d
   ============================================================ */

async function tabDemanda(panel) {
  const r = await api(`/ventas/demanda?dias=${caja.dias}`);
  const ej = r.productos.find((p) => p.unidades_periodo > 0);

  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>${S('¿Cuánto vendes al año en realidad?', 'Demanda real a partir de las ventas')}</h2>
          <p class="sub">${textoPeriodo(r)}</p>
        </div>
        <div class="acciones-fila sin-margen">
          ${selectorDias('selDiasDem')}
          <button class="btn btn-primario" id="btnActTodos">${ico('refresh-cw')} ${S('Usar mis ventas reales en todos', 'Actualizar demanda d con datos reales')}</button>
        </div>
      </div>

      <div class="tabla-wrap">
        <table class="${esSimple() ? 'tabla-simple' : ''}">
          <thead><tr>
            <th>Producto</th>
            <th class="num">Unidades (${r.dias} d)</th>
            ${esSimple() ? `
            <th class="num"><span class="th-ayuda">Ventas al año (registrado) ${ayuda('demanda')}</span></th>
            <th class="num"><span class="th-ayuda">Ventas al año (según ventas) ${ayuda('demandaReal')}</span></th>
            <th class="num">Diferencia</th>
            <th class="num"><span class="th-ayuda">Cantidad ideal a pedir ${ayuda('cantidad')}</span></th>
            <th class="num"><span class="th-ayuda">Pedir cuando queden ${ayuda('reorden')}</span></th>` : `
            <th class="num">d actual</th>
            <th class="num">d real</th>
            <th class="num">Diferencia</th>
            <th class="num">Q* actual → real</th>
            <th class="num">R actual → real</th>`}
            <th class="acciones"></th>
          </tr></thead>
          <tbody>
            ${r.productos.map((p) => {
              const igual = p.d_real === p.d_actual;
              const dif = p.diferencia_pct;
              return `<tr>
                <td><div class="celda-producto">${esc(p.nombre)}<span>${esc(p.categoria)}</span></div></td>
                <td class="num">${fmtNum(p.unidades_periodo)}</td>
                <td class="num">${fmtNum(p.d_actual)}</td>
                <td class="num"><strong>${fmtNum(p.d_real)}</strong></td>
                <td class="num">${dif === null ? '—' : `<span class="${Math.abs(dif) < 0.5 ? '' : dif < 0 ? 'texto-peligro' : 'texto-ok'}">${dif > 0 ? '+' : ''}${esSimple() ? Math.round(dif) : fmt(dif, 1)} %</span>`}</td>
                ${esSimple() ? `
                <td class="num">${fmtEntero(p.Q_actual)} → ${p.Q_real === null ? '—' : `<strong>${fmtEntero(p.Q_real)}</strong>`}</td>
                <td class="num">${fmtNum(Math.floor(p.R_actual + 1e-9))} → ${p.R_real === null ? '—' : `<strong>${fmtNum(Math.floor(p.R_real + 1e-9))}</strong>`}</td>` : `
                <td class="num">${fmt(p.Q_actual, 1)} → ${p.Q_real === null ? '—' : `<strong>${fmt(p.Q_real, 1)}</strong>`}</td>
                <td class="num">${fmt(p.R_actual, 1)} → ${p.R_real === null ? '—' : `<strong>${fmt(p.R_real, 1)}</strong>`}</td>`}
                <td class="acciones">${p.d_real > 0
                  ? `<button class="btn btn-chico" data-act="${p.id}" ${igual ? 'disabled' : ''}>${igual ? 'Al día' : 'Actualizar'}</button>`
                  : '<span class="formula-nota">Sin ventas</span>'}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>

      <div class="grid grid-formulas">
        ${formula(L`d_{real} = \dfrac{\text{unidades vendidas en } n \text{ días}}{n} \times 365`,
          ej ? L`d_{real} = \dfrac{${tex(ej.unidades_periodo, 0)}}{${r.dias}} \times 365 = ${tex(ej.d_real, 0)}\ \text{u/año}` : null,
          ej ? `Ejemplo con ${esc(ej.nombre)}. Se redondea a unidades enteras.` : '')}
        ${formula(L`Q^* = \sqrt{\dfrac{2\,d_{real}\,K}{h}}, \qquad R = \dfrac{d_{real}}{365}\,L`, null,
          'Al actualizar d, el EOQ y el punto de reorden del módulo de Inventarios se recalculan con la demanda observada.')}
      </div>
    </div>`;

  renderTex(panel);

  document.getElementById('selDiasDem').addEventListener('change', (e) => {
    caja.dias = Number(e.target.value);
    tabDemanda(panel);
  });

  panel.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () =>
    actualizarDemandas([Number(b.dataset.act)], r, panel)));

  document.getElementById('btnActTodos').addEventListener('click', () => actualizarDemandas(null, r, panel));
}

async function actualizarDemandas(ids, datos, panel) {
  const afectados = datos.productos.filter((p) => (ids === null || ids.includes(p.id)) && p.d_real > 0 && p.d_real !== p.d_actual);
  if (!afectados.length) return toast('La demanda ya está actualizada.');

  const ok = await confirmar({
    titulo: S('Usar mis ventas reales', 'Actualizar demanda anual d'),
    mensaje: `
      <p>Se reemplazará la demanda anual de <strong>${afectados.length}</strong> producto(s) por la demanda observada
        en los últimos ${datos.dias} días:</p>
      <div class="tabla-wrap"><table>
        <thead><tr><th>Producto</th><th class="num">${S('Registrado', 'd actual')}</th><th class="num">${S('Según ventas', 'd real')}</th></tr></thead>
        <tbody>${afectados.map((p) => `<tr><td>${esc(p.nombre)}</td><td class="num">${fmtNum(p.d_actual)}</td><td class="num"><strong>${fmtNum(p.d_real)}</strong></td></tr>`).join('')}</tbody>
      </table></div>
      <p class="sub" style="margin-top:10px">${S('La cantidad ideal a pedir y el momento de pedir de estos productos se recalcularán.', 'El EOQ, N, T y R de estos productos cambiarán.')}</p>`,
    textoOk: 'Actualizar',
  });
  if (!ok) return;

  try {
    const r = await api('/ventas/demanda/actualizar', {
      method: 'POST', body: { ids: ids ?? afectados.map((p) => p.id), dias: datos.dias },
    });
    toast(`Demanda actualizada en ${r.actualizados.length} producto(s)`);
    if (r.omitidos.length) toast(`${r.omitidos.length} sin ventas, no se modificaron`, 'error');
    caja.productos = [];
    await tabDemanda(panel);
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ============================================================
   4. Tasa de llegadas λ por hora → Colas
   ============================================================ */

async function tabLlegadas(panel) {
  const r = await api(`/ventas/llegadas?dias=${caja.dias}`);
  if (!r.porHora.some((x) => x.hora === caja.horaSel)) caja.horaSel = r.pico?.hora ?? null;

  panel.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>${S('¿Cuántos clientes llegan en cada hora?', 'Tasa de llegada de clientes λ por hora')}</h2>
          <p class="sub">${textoPeriodo(r)} Cada ticket = un cliente.</p>
        </div>
        ${selectorDias('selDiasLl')}
      </div>
      ${r.total_clientes ? `
      <div class="grid grid-kpi grid-kpi-interno">
        <div class="kpi kpi-plano" style="--color:${COLOR.peligro}"><span class="kpi-label">${S('Hora con más clientes', 'Hora pico')}</span>
          <span class="kpi-valor">${franja(r.pico.hora)}</span></div>
        <div class="kpi kpi-plano" style="--color:${COLOR.peligro}"><span class="kpi-label">${S('Clientes por hora a esa hora', 'λ en hora pico')}</span>
          <span class="kpi-valor">${S(fmtClientesHora(r.pico.lambda), fmt(r.pico.lambda, 2))} <small>clientes/h</small></span></div>
        <div class="kpi kpi-plano" style="--color:${COLOR.primario}"><span class="kpi-label">${S(`Promedio en el día (${r.horas_atencion} h abiertas)`, `λ promedio (${r.horas_atencion} h de atención)`)}</span>
          <span class="kpi-valor">${S(fmtClientesHora(r.lambda_promedio), fmt(r.lambda_promedio, 2))} <small>clientes/h</small></span></div>
        <div class="kpi kpi-plano" style="--color:${COLOR.acento}"><span class="kpi-label">Clientes en el período</span>
          <span class="kpi-valor">${fmtNum(r.total_clientes)}</span></div>
      </div>
      <div class="chart-box chart-alto"><canvas id="gLambda"></canvas></div>
      <p class="formula-nota">${S('Toca una barra para elegir una hora y ver cuántas cajas abrir. En rojo, la hora con más clientes.',
        'Haz clic en una barra para elegir la franja que se enviará a Colas. La barra roja es la hora pico.')}</p>

      <div class="enviar-colas" id="enviarColas"></div>

      <div class="grid grid-formulas">
        ${formula(L`\lambda_h = \dfrac{\text{clientes que llegaron en la franja } h}{n \text{ días observados}}`,
          L`\lambda_{${r.pico.hora}} = \dfrac{${r.pico.clientes}}{${r.dias}} = ${tex(r.pico.lambda, 3)}\ \text{clientes/h}`,
          'Ejemplo con la hora pico. Se asume que las llegadas siguen un proceso de Poisson con tasa λ constante dentro de cada franja de una hora.')}
        ${formula(L`\bar\lambda = \dfrac{\text{total de clientes}}{n \cdot \text{horas de atención}}`,
          L`\bar\lambda = \dfrac{${r.total_clientes}}{${r.dias} \times ${r.horas_atencion}} = ${tex(r.lambda_promedio, 3)}\ \text{clientes/h}`,
          'λ promedio de todo el horario. Para dimensionar las cajas conviene analizar la hora pico.')}
      </div>` : estadoVacio({ icono: 'clock', titulo: 'Sin ventas en el período', texto: 'Registra ventas o elige un período más largo para estimar λ.' })}
    </div>

    ${r.total_clientes ? `
    <div class="card seccion">
      <h2>Detalle por franja horaria</h2>
      <div class="tabla-wrap">
        <table>
          <thead><tr><th>${S('Hora', 'Franja')}</th><th class="num">Clientes (${r.dias} d)</th><th class="num">${S('Clientes por hora', 'λ (clientes/h)')}</th><th class="acciones"></th></tr></thead>
          <tbody>
            ${r.porHora.map((x) => `<tr class="${x.hora === r.pico.hora ? 'fila-pico' : ''}">
              <td>${franja(x.hora)} ${x.hora === r.pico.hora ? '<span class="badge badge-peligro">Pico</span>' : ''}</td>
              <td class="num">${fmtNum(x.clientes)}</td>
              <td class="num"><strong>${S(x.clientes ? fmtClientesHora(x.lambda) : '0', fmt(x.lambda, 3))}</strong></td>
              <td class="acciones">${x.clientes
                ? `<button class="btn btn-chico" data-colas="${x.hora}">${ico('users')} ${S('Ver cajas', 'Analizar')}</button>` : ''}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>` : ''}`;

  document.getElementById('selDiasLl').addEventListener('change', (e) => {
    caja.dias = Number(e.target.value);
    tabLlegadas(panel);
  });
  if (!r.total_clientes) return;

  renderTex(panel);
  panel.querySelectorAll('[data-colas]').forEach((b) => b.addEventListener('click', () =>
    enviarAColas(r.porHora.find((x) => x.hora === Number(b.dataset.colas)), r)));

  const colores = () => r.porHora.map((x) =>
    x.hora === r.pico.hora ? COLOR.peligro : x.hora === caja.horaSel ? COLOR.suaveFuerte : COLOR.suave);

  const g = nuevoGrafico('gLambda', {
    type: 'bar',
    data: {
      labels: r.porHora.map((x) => `${String(x.hora).padStart(2, '0')}:00`),
      datasets: [{
        label: S('Clientes por hora', 'λ (clientes/h)'), data: r.porHora.map((x) => x.lambda),
        backgroundColor: colores(), borderRadius: 6,
        borderColor: r.porHora.map((x) => (x.hora === caja.horaSel ? COLOR.suaveFuerte : 'transparent')),
        borderWidth: 2,
      }],
    },
    options: {
      onClick: (evt, els) => {
        if (!els.length) return;
        caja.horaSel = r.porHora[els[0].index].hora;
        g.data.datasets[0].backgroundColor = colores();
        g.data.datasets[0].borderColor = r.porHora.map((x) => (x.hora === caja.horaSel ? COLOR.suaveFuerte : 'transparent'));
        g.update();
        renderEnviar(r);
      },
      onHover: (evt, els) => { evt.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
      plugins: {
        tooltip: {
          callbacks: {
            title: (it) => franja(r.porHora[it[0].dataIndex].hora),
            label: (it) => {
              const x = r.porHora[it.dataIndex];
              return [S(`Unos ${fmt(x.lambda, 1)} clientes por hora`, `λ = ${fmt(x.lambda, 3)} clientes/h`), `${x.clientes} clientes en ${r.dias} días`];
            },
          },
        },
      },
      scales: {
        x: { grid: { display: false }, title: { display: true, text: 'Hora del día' } },
        y: { beginAtZero: true, grid: { color: COLOR.grid }, title: { display: true, text: S('Clientes por hora', 'λ (clientes por hora)') } },
      },
    },
  });

  renderEnviar(r);
}

function renderEnviar(r) {
  const x = r.porHora.find((h) => h.hora === caja.horaSel);
  const cont = document.getElementById('enviarColas');
  if (!x) { cont.innerHTML = ''; return; }
  cont.innerHTML = `
    <div>
      <div class="kpi-label">${S('Hora elegida', 'Franja seleccionada')} ${x.hora === r.pico.hora ? S('(la de más clientes)', '(hora pico)') : ''}</div>
      <div class="enviar-valor">${franja(x.hora)} · ${S(`${fmtClientesHora(x.lambda)} clientes por hora`, `λ = ${fmt(x.lambda, 3)} clientes/h`)}</div>
    </div>
    <button class="btn btn-primario" id="btnEnviarColas" ${x.clientes ? '' : 'disabled'}>${S('Ver cuántas cajas abrir', 'Analizar esta hora en Colas')} ${ico('arrow-right')}</button>`;
  document.getElementById('btnEnviarColas').addEventListener('click', () => enviarAColas(x, r));
}

function enviarAColas(x, r) {
  const qs = new URLSearchParams({
    lambda: x.lambda.toFixed(4), hora: x.hora, clientes: x.clientes, dias: r.dias,
  });
  location.hash = `#/colas?${qs}`;
}
