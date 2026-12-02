const pad = (n) => String(n).padStart(2, '0');

/** Fecha en hora local con formato 'YYYY-MM-DD HH:MM:SS' (el que usa la tabla ventas). */
function formatearFechaLocal(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
         `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const esFechaISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Cuántas veces aparece el día de la semana `dia` (0 = domingo) entre dos fechas ISO, ambas incluidas. */
function contarDiaSemana(desde, hasta, dia) {
  const fin = new Date(`${hasta}T12:00:00Z`);
  let n = 0;
  for (const d = new Date(`${desde}T12:00:00Z`); d <= fin; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() === dia) n++;
  }
  return n;
}

module.exports = { formatearFechaLocal, esFechaISO, contarDiaSemana };
