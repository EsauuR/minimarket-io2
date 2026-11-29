const { db } = require('../db/database');
const { leerEntrada, leerCostos } = require('./colas');
const { ErrorValidacion } = require('../errores');

function obtenerConfig() {
  return db.prepare('SELECT * FROM config_caja ORDER BY id LIMIT 1').get() || null;
}

/** Guarda s, tiempo de atención, K y costos (λ no se guarda: se calcula de las ventas). */
function guardarConfig(datos) {
  // Reutiliza las validaciones del módulo de colas (λ ficticio = 1 solo para validar)
  // y junta los errores de ambas para mostrarlos todos a la vez
  let e; let c; const errores = {};
  try { e = leerEntrada({ ...datos, lambda: 1 }); } catch (err) { if (!err.errores) throw err; Object.assign(errores, err.errores); }
  try { c = leerCostos(datos); } catch (err) { if (!err.errores) throw err; Object.assign(errores, err.errores); }
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);
  const fila = {
    num_cajas: e.s,
    tiempo_atencion_min: e.tiempo,
    capacidad_maxima: e.K,
    costo_cajero_hora: c.cs,
    costo_espera_cliente_hora: c.cw,
  };
  const actual = obtenerConfig();
  if (actual) {
    db.prepare(`UPDATE config_caja SET num_cajas = @num_cajas, tiempo_atencion_min = @tiempo_atencion_min,
      capacidad_maxima = @capacidad_maxima, costo_cajero_hora = @costo_cajero_hora,
      costo_espera_cliente_hora = @costo_espera_cliente_hora WHERE id = @id`).run({ ...fila, id: actual.id });
  } else {
    db.prepare(`INSERT INTO config_caja (num_cajas, tiempo_atencion_min, capacidad_maxima, costo_cajero_hora, costo_espera_cliente_hora)
      VALUES (@num_cajas, @tiempo_atencion_min, @capacidad_maxima, @costo_cajero_hora, @costo_espera_cliente_hora)`).run(fila);
  }
  return obtenerConfig();
}

module.exports = { obtenerConfig, guardarConfig };
