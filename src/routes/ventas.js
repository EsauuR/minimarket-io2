const router = require('express').Router();
const ventas = require('../services/ventas');

// Historial con filtros: ?desde=YYYY-MM-DD&hasta=YYYY-MM-DD&producto_id=N&limite=N
router.get('/', (req, res) => {
  const { desde, hasta, producto_id } = req.query;
  const limite = parseInt(req.query.limite, 10) || 50;
  res.json(ventas.listar({ desde, hasta, producto_id, limite }));
});

router.get('/hoy', (req, res) => res.json(ventas.ventasDeHoy()));

// Registrar venta (carrito). Body: { items: [{ producto_id, cantidad }] } · descuenta stock
router.post('/', (req, res) => res.status(201).json(ventas.registrar(req.body || {})));

// Demanda real a partir de las ventas: ?dias=30
router.get('/demanda', (req, res) => res.json(ventas.demandaReal(req.query.dias)));

// Actualiza demanda_anual. Body: { ids?: number[], dias?: number }  (sin ids → todos)
router.post('/demanda/actualizar', (req, res) => {
  const { ids, dias } = req.body || {};
  res.json(ventas.actualizarDemanda({ ids: Array.isArray(ids) ? ids : null, dias }));
});

// Tasa de llegadas λ por hora: ?dias=30 · opcional &dia=0..6 (0 = domingo) para un día de la semana
router.get('/llegadas', (req, res) => res.json(ventas.llegadasPorHora(req.query.dias, req.query.dia)));

// Comprobante de una venta
router.get('/:id', (req, res) => res.json(ventas.obtener(req.params.id)));

module.exports = router;
