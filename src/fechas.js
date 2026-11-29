const pad = (n) => String(n).padStart(2, '0');

/** Fecha en hora local con formato 'YYYY-MM-DD HH:MM:SS' (el que usa la tabla ventas). */
function formatearFechaLocal(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
         `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const esFechaISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

module.exports = { formatearFechaLocal, esFechaISO };
