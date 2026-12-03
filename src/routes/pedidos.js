const router = require('express').Router();
const pedidos = require('../services/pedidos');

// ?estado=pendiente|recibido (vacío = todos)
router.get('/', (req, res) => res.json(pedidos.listar({ estado: req.query.estado || '' })));
router.get('/:id', (req, res) => res.json(pedidos.obtener(req.params.id)));
// Body: { producto_id, cantidad, proveedor?, fecha_estimada? }
router.post('/', (req, res) => res.status(201).json(pedidos.crear(req.body || {})));
// Pendiente → Recibido (suma la cantidad al stock)
router.post('/:id/recibir', (req, res) => res.json(pedidos.recibir(req.params.id, req.body || {})));
// Solo pedidos pendientes
router.delete('/:id', (req, res) => res.json(pedidos.eliminar(req.params.id)));

module.exports = router;
