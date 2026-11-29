/**
 * Autenticación: contraseñas con scrypt (módulo crypto de Node) y sesiones con cookie httpOnly.
 */
const crypto = require('crypto');
const { db } = require('../db/database');
const { ErrorValidacion } = require('../errores');
const { formatearFechaLocal } = require('../fechas');

const DURACION_SESION_MS = 8 * 60 * 60 * 1000; // 8 horas
const LARGO_MIN_CLAVE = 6;
const USUARIO_INICIAL = 'admin';
const CLAVE_INICIAL = process.env.ADMIN_PASSWORD || 'admin123';

// ---------- Hash de contraseñas ----------
function hashClave(clave) {
  const sal = crypto.randomBytes(16);
  const hash = crypto.scryptSync(clave, sal, 64);
  return `scrypt$${sal.toString('hex')}$${hash.toString('hex')}`;
}

function verificarClave(clave, guardado) {
  const [alg, salHex, hashHex] = String(guardado).split('$');
  if (alg !== 'scrypt' || !salHex || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const calculado = crypto.scryptSync(String(clave), Buffer.from(salHex, 'hex'), esperado.length);
  return crypto.timingSafeEqual(esperado, calculado);
}

// Hash falso para que un usuario inexistente tarde lo mismo que uno existente
const HASH_FALSO = hashClave(crypto.randomBytes(8).toString('hex'));

// ---------- Usuarios ----------
function crearOActualizarUsuario(usuario, clave, nombre = 'Administrador') {
  if (String(clave).length < LARGO_MIN_CLAVE) throw new Error(`La contraseña debe tener al menos ${LARGO_MIN_CLAVE} caracteres.`);
  const existente = db.prepare('SELECT id FROM usuarios WHERE usuario = ?').get(usuario);
  if (existente) {
    db.prepare('UPDATE usuarios SET clave_hash = ? WHERE id = ?').run(hashClave(clave), existente.id);
    db.prepare('DELETE FROM sesiones WHERE usuario_id = ?').run(existente.id);
    return { id: existente.id, creado: false };
  }
  const info = db.prepare('INSERT INTO usuarios (usuario, nombre, clave_hash, creado_en) VALUES (?, ?, ?, ?)')
    .run(usuario, nombre, hashClave(clave), formatearFechaLocal());
  return { id: Number(info.lastInsertRowid), creado: true };
}

/** Crea el usuario admin si la tabla está vacía. Devuelve true si lo creó. */
function asegurarAdmin() {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get();
  if (n > 0) return false;
  crearOActualizarUsuario(USUARIO_INICIAL, CLAVE_INICIAL, 'Administrador');
  return true;
}

// ---------- Sesiones ----------
/**
 * Secreto del servidor para las sesiones. En producción (Render) llega por la variable SESSION_SECRET;
 * el valor por defecto es solo para desarrollo local.
 */
const SECRETO_DESARROLLO = 'solo-desarrollo-local-no-usar-en-produccion';
const SECRETO_SESION = process.env.SESSION_SECRET || SECRETO_DESARROLLO;
const usaSecretoDesarrollo = () => SECRETO_SESION === SECRETO_DESARROLLO;

/**
 * En la tabla sesiones se guarda el HMAC-SHA256(token, SESSION_SECRET), nunca el token en claro:
 * quien lea la base de datos no puede reconstruir una cookie válida sin conocer el secreto.
 */
const sha256 = (t) => crypto.createHmac('sha256', SECRETO_SESION).update(String(t)).digest('hex');

function iniciarSesion(usuario, clave) {
  const u = db.prepare('SELECT * FROM usuarios WHERE usuario = ?').get(String(usuario ?? '').trim());
  const ok = verificarClave(String(clave ?? ''), u ? u.clave_hash : HASH_FALSO);
  if (!u || !ok) return null;

  db.prepare('DELETE FROM sesiones WHERE expira < ?').run(Date.now());
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sesiones (token_hash, usuario_id, expira) VALUES (?, ?, ?)')
    .run(sha256(token), u.id, Date.now() + DURACION_SESION_MS);
  return { token, usuario: publico(u) };
}

function obtenerSesion(token) {
  if (!token) return null;
  const fila = db.prepare(`
    SELECT u.*, s.expira FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.token_hash = ?`).get(sha256(token));
  if (!fila) return null;
  if (fila.expira < Date.now()) {
    db.prepare('DELETE FROM sesiones WHERE token_hash = ?').run(sha256(token));
    return null;
  }
  return publico(fila);
}

function cerrarSesion(token) {
  if (token) db.prepare('DELETE FROM sesiones WHERE token_hash = ?').run(sha256(token));
}

function cambiarClave(usuarioId, actual, nueva, tokenActual) {
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(usuarioId);
  const errores = {};
  if (!u || !verificarClave(String(actual ?? ''), u.clave_hash)) errores.actual = 'La contraseña actual no es correcta.';
  if (String(nueva ?? '').length < LARGO_MIN_CLAVE) errores.nueva = `Debe tener al menos ${LARGO_MIN_CLAVE} caracteres.`;
  else if (nueva === actual) errores.nueva = 'Debe ser distinta de la actual.';
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);

  db.prepare('UPDATE usuarios SET clave_hash = ? WHERE id = ?').run(hashClave(nueva), u.id);
  // Cierra las demás sesiones del usuario, conserva la actual
  db.prepare('DELETE FROM sesiones WHERE usuario_id = ? AND token_hash <> ?').run(u.id, sha256(tokenActual));
}

const publico = (u) => ({ id: u.id, usuario: u.usuario, nombre: u.nombre });

// ---------- Límite de intentos fallidos por IP ----------
const intentos = new Map(); // ip → { fallos, hasta }
const MAX_FALLOS = 5;
const BLOQUEO_MS = 5 * 60 * 1000;

function bloqueado(ip) {
  const r = intentos.get(ip);
  if (!r) return 0;
  if (r.hasta && r.hasta > Date.now()) return Math.ceil((r.hasta - Date.now()) / 1000);
  if (r.hasta && r.hasta <= Date.now()) intentos.delete(ip);
  return 0;
}
function registrarFallo(ip) {
  const r = intentos.get(ip) || { fallos: 0, hasta: 0 };
  r.fallos++;
  if (r.fallos >= MAX_FALLOS) { r.hasta = Date.now() + BLOQUEO_MS; r.fallos = 0; }
  intentos.set(ip, r);
}
const limpiarFallos = (ip) => intentos.delete(ip);

// ---------- Cookies ----------
const COOKIE = 'sid';
function leerCookie(req, nombre = COOKIE) {
  const raw = req.headers.cookie || '';
  for (const parte of raw.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nombre) return decodeURIComponent(v.join('='));
  }
  return null;
}
/**
 * Cookie de sesión. Se marca «Secure» si la petición llegó por HTTPS (req.secure; detrás del proxy
 * de Render funciona gracias a app.set('trust proxy', 1)) o si se fuerza con COOKIE_SECURE=1.
 */
function cookieSesion(token, maxAgeMs = DURACION_SESION_MS, segura = false) {
  return `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(maxAgeMs / 1000)}`
    + (segura || process.env.COOKIE_SECURE === '1' ? '; Secure' : '');
}

/** Middleware: exige sesión válida. */
function requerirSesion(req, res, next) {
  const u = obtenerSesion(leerCookie(req));
  if (!u) return res.status(401).json({ error: 'Tu sesión expiró o no has iniciado sesión.' });
  req.usuario = u;
  next();
}

module.exports = {
  asegurarAdmin, crearOActualizarUsuario, iniciarSesion, cerrarSesion, cambiarClave,
  bloqueado, registrarFallo, limpiarFallos, leerCookie, cookieSesion, requerirSesion,
  usaSecretoDesarrollo, USUARIO_INICIAL, CLAVE_INICIAL,
};
