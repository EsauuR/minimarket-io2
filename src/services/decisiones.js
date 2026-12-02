const { db } = require('../db/database');
const { ErrorValidacion, ErrorNoEncontrado } = require('../errores');

const aNumero = (valor) => (valor === '' || valor === null || valor === undefined ? NaN : Number(valor));
const redondearBs = (valor) => Math.round(valor * 100) / 100;

function leerLista(lista, campo, etiqueta) {
  const errores = {};
  if (!Array.isArray(lista) || lista.length !== 3) {
    errores[campo] = `Ingresa exactamente tres valores para ${etiqueta.toLowerCase()}.`;
    return { errores, valores: [] };
  }

  const valores = lista.map((valor, indice) => {
    const numero = aNumero(typeof valor === 'object' && valor !== null ? valor[campo] : valor);
    if (!Number.isInteger(numero) || numero < 0 || numero > 10000000) {
      errores[`${campo}.${indice}`] = 'Debe ser un número entero entre 0 y 10 000 000.';
    }
    return numero;
  });
  return { errores, valores };
}

function leerProbabilidades(lista) {
  if (lista === undefined) return { errores: {}, valores: [100 / 3, 100 / 3, 100 / 3] };

  const errores = {};
  if (!Array.isArray(lista) || lista.length !== 3) {
    return {
      errores: { probabilidades: 'Ingresa una probabilidad para cada escenario de demanda.' },
      valores: [],
    };
  }

  const valores = lista.map((valor, indice) => {
    const numero = aNumero(valor);
    if (!Number.isFinite(numero) || numero < 0 || numero > 100) {
      errores[`probabilidades.${indice}`] = 'Debe ser un porcentaje entre 0 y 100.';
    }
    return numero;
  });
  const suma = valores.reduce((total, valor) => total + valor, 0);
  if (valores.every(Number.isFinite) && Math.abs(suma - 100) > 0.0001) {
    errores.probabilidades = `Las probabilidades deben sumar 100% (suma actual: ${redondearBs(suma)}%).`;
  }
  return { errores, valores };
}

function leerCoeficienteOptimismo(valor) {
  if (valor === undefined) return { errores: {}, valor: 0.5 };

  const numero = aNumero(valor);
  if (!Number.isFinite(numero) || numero < 0 || numero > 1) {
    return {
      errores: { coeficiente_optimismo: 'Debe ser un coeficiente entre 0 y 1.' },
      valor: NaN,
    };
  }
  return { errores: {}, valor: numero };
}

function calcular(datos = {}) {
  const productoId = aNumero(datos.producto_id);
  const horizonte = aNumero(datos.horizonte_dias);
  const errores = {};
  if (!Number.isInteger(productoId) || productoId < 1) errores.producto_id = 'Selecciona un producto.';
  if (!Number.isInteger(horizonte) || horizonte < 1 || horizonte > 365) {
    errores.horizonte_dias = 'El período debe ser un número entero entre 1 y 365 días.';
  }

  const demandas = leerLista(datos.demandas, 'demandas', 'demandas');
  const pedidos = leerLista(datos.pedidos, 'pedidos', 'cantidades de pedido');
  const probabilidades = leerProbabilidades(datos.probabilidades);
  const coeficienteOptimismo = leerCoeficienteOptimismo(datos.coeficiente_optimismo);
  Object.assign(
    errores,
    demandas.errores,
    pedidos.errores,
    probabilidades.errores,
    coeficienteOptimismo.errores,
  );
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);

  const producto = db.prepare(`
    SELECT id, nombre, stock_actual, costo_unitario, precio_venta, demanda_anual
    FROM productos WHERE id = ?`).get(productoId);
  if (!producto) throw new ErrorNoEncontrado('El producto seleccionado no existe.');

  const escenarios = demandas.valores.map((demanda, indice) => ({
    nombre: ['Baja', 'Normal', 'Alta'][indice],
    demanda,
    probabilidad: probabilidades.valores[indice],
  }));
  const alternativas = pedidos.valores.map((cantidad, indice) => ({
    nombre: ['Pedido pequeño', 'Pedido medio', 'Pedido grande'][indice],
    cantidad,
  }));
  const filas = alternativas.map((alternativa) => {
    const pagos = escenarios.map((escenario) => {
      const disponibles = producto.stock_actual + alternativa.cantidad;
      const vendidas = Math.min(disponibles, escenario.demanda);
      const sobrantes = Math.max(disponibles - escenario.demanda, 0);
      const demandaNoAtendida = Math.max(escenario.demanda - disponibles, 0);
      const ingresos = vendidas * producto.precio_venta;
      const costoPedido = alternativa.cantidad * producto.costo_unitario;
      return {
        escenario: escenario.nombre,
        demanda: escenario.demanda,
        vendidas,
        sobrantes,
        demanda_no_atendida: demandaNoAtendida,
        ingresos: redondearBs(ingresos),
        costo_pedido: redondearBs(costoPedido),
        resultado_caja: redondearBs(ingresos - costoPedido),
      };
    });
    const resultados = pagos.map((pago) => pago.resultado_caja);
    const vme = redondearBs(pagos.reduce(
      (suma, pago, indice) => suma + pago.resultado_caja * probabilidades.valores[indice] / 100,
      0,
    ));
    return {
      ...alternativa,
      pagos,
      mejor_caso: Math.max(...resultados),
      peor_caso: Math.min(...resultados),
      promedio: redondearBs(resultados.reduce((suma, resultado) => suma + resultado, 0) / resultados.length),
      vme,
    };
  });

  const mejoresResultados = escenarios.map((_, indice) => Math.max(
    ...filas.map((fila) => fila.pagos[indice].resultado_caja),
  ));
  filas.forEach((fila) => {
    fila.arrepentimientos = fila.pagos.map((pago, indice) =>
      redondearBs(mejoresResultados[indice] - pago.resultado_caja));
    fila.maximo_arrepentimiento = Math.max(...fila.arrepentimientos);
    fila.hurwicz = redondearBs(
      coeficienteOptimismo.valor * fila.mejor_caso
      + (1 - coeficienteOptimismo.valor) * fila.peor_caso,
    );
  });

  const recomendar = (campo) => filas.reduce((mejor, fila) => fila[campo] > mejor[campo] ? fila : mejor);
  const recomendarMenor = (campo) => filas.reduce((mejor, fila) => fila[campo] < mejor[campo] ? fila : mejor);
  const ganadores = {
    optimista: recomendar('mejor_caso'),
    prudente: recomendar('peor_caso'),
    equilibrada: recomendar('promedio'),
    hurwicz: recomendar('hurwicz'),
    savage: recomendarMenor('maximo_arrepentimiento'),
    vme: recomendar('vme'),
  };

  return {
    producto: {
      id: producto.id,
      nombre: producto.nombre,
      stock_actual: producto.stock_actual,
      costo_unitario: producto.costo_unitario,
      precio_venta: producto.precio_venta,
      demanda_anual: producto.demanda_anual,
    },
    horizonte_dias: horizonte,
    coeficiente_optimismo: coeficienteOptimismo.valor,
    probabilidades: probabilidades.valores,
    escenarios,
    filas,
    recomendaciones: {
      optimista: ganadores.optimista.cantidad,
      prudente: ganadores.prudente.cantidad,
      equilibrada: ganadores.equilibrada.cantidad,
      hurwicz: ganadores.hurwicz.cantidad,
      savage: ganadores.savage.cantidad,
      vme: ganadores.vme.cantidad,
    },
  };
}

module.exports = { calcular };
