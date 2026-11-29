const router = require('express').Router();
const auth = require('../services/auth');

router.post('/login', (req, res) => {
  const ip = req.ip; // IP real del cliente (con 'trust proxy' se lee de X-Forwarded-For en Render)
  const espera = auth.bloqueado(ip);
  if (espera) {
    return res.status(429).json({ error: `Demasiados intentos fallidos. Intenta de nuevo en ${Math.ceil(espera / 60)} min.` });
  }
  const { usuario, clave } = req.body || {};
  if (!usuario || !clave) {
    return res.status(400).json({ error: 'Ingresa usuario y contraseña.', errores: {
      ...(usuario ? {} : { usuario: 'Ingresa tu usuario.' }), ...(clave ? {} : { clave: 'Ingresa tu contraseña.' }),
    } });
  }
  const s = auth.iniciarSesion(usuario, clave);
  if (!s) {
    auth.registrarFallo(ip);
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
  }
  auth.limpiarFallos(ip);
  res.setHeader('Set-Cookie', auth.cookieSesion(s.token, undefined, req.secure));
  res.json({ usuario: s.usuario });
});

router.post('/logout', (req, res) => {
  auth.cerrarSesion(auth.leerCookie(req));
  res.setHeader('Set-Cookie', auth.cookieSesion('', 0, req.secure));
  res.json({ ok: true });
});

router.get('/yo', auth.requerirSesion, (req, res) => res.json({ usuario: req.usuario }));

router.post('/clave', auth.requerirSesion, (req, res) => {
  const { actual, nueva } = req.body || {};
  auth.cambiarClave(req.usuario.id, actual, nueva, auth.leerCookie(req));
  res.json({ ok: true });
});

module.exports = router;
