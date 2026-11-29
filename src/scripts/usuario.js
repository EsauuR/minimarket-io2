/**
 * Crea un usuario o cambia su contraseña desde la terminal.
 *   npm run usuario -- admin MiClaveNueva
 */
const { db, crearTablas } = require('../db/database');
const { crearOActualizarUsuario } = require('../services/auth');

const [usuario, clave, ...nombre] = process.argv.slice(2);
if (!usuario || !clave) {
  console.log('Uso: npm run usuario -- <usuario> <contraseña> [nombre]');
  process.exit(1);
}
crearTablas();
try {
  const r = crearOActualizarUsuario(usuario, clave, nombre.join(' ') || 'Administrador');
  console.log(r.creado ? `Usuario «${usuario}» creado.` : `Contraseña de «${usuario}» actualizada (se cerraron sus sesiones).`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  db.close();
}
