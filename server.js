const express = require('express');
const path = require('path');

const { db, crearTablas } = require('./src/db/database');
const { sembrarDatos } = require('./src/db/seed');
const auth = require('./src/services/auth');

const authRoutes = require('./src/routes/auth');
const productosRoutes = require('./src/routes/productos');
const inventariosRoutes = require('./src/routes/inventarios');
const ventasRoutes = require('./src/routes/ventas');
const cajaRoutes = require('./src/routes/caja');
const colasRoutes = require('./src/routes/colas');
const dashboardRoutes = require('./src/routes/dashboard');

// Inicializa la base de datos, carga datos de ejemplo si está vacía y crea el usuario admin
crearTablas();
sembrarDatos(db);
if (auth.asegurarAdmin()) {
  console.log(`Usuario inicial creado → usuario: ${auth.USUARIO_INICIAL} · contraseña: ${auth.CLAVE_INICIAL}`);
  console.log('Cámbiala desde el menú de usuario o con: npm run usuario -- admin <nueva>');
}

const app = express();
const PORT = process.env.PORT || 3000;
const nm = (p) => path.join(__dirname, 'node_modules', p);

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// Librerías del frontend servidas localmente (funciona sin internet)
app.use('/vendor/chart', express.static(nm('chart.js/dist')));
app.use('/vendor/katex', express.static(nm('katex/dist')));
app.use('/vendor/lucide', express.static(nm('lucide/dist/umd')));
app.use('/vendor/inter', express.static(nm('@fontsource-variable/inter')));
app.use(express.static(path.join(__dirname, 'public')));

// API: /api/auth es pública; todo lo demás exige sesión
app.use('/api/auth', authRoutes);
app.use('/api', auth.requerirSesion);
app.use('/api/productos', productosRoutes);
app.use('/api/inventarios', inventariosRoutes);
app.use('/api/ventas', ventasRoutes);
app.use('/api/config-caja', cajaRoutes);
app.use('/api/colas', colasRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

// Manejo de errores (validación → 400, no encontrado → 404, resto → 500)
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es JSON válido.' });
  }
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message, errores: err.errores });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

app.listen(PORT, () => {
  console.log(`Minimarket IO II en ejecución: http://localhost:${PORT}`);
});
