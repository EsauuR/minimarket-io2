const router = require('express').Router();
const productos = require('../services/productos');

const id = (req) => Number(req.params.id);

router.get('/', (req, res) => res.json(productos.listar()));
router.get('/:id', (req, res) => res.json(productos.obtenerOFallar(id(req))));
router.post('/', (req, res) => res.status(201).json(productos.crear(req.body || {})));
router.put('/:id', (req, res) => res.json(productos.actualizar(id(req), req.body || {})));
// Registrar un pedido recibido (suma unidades al stock). Body: { cantidad }
router.post('/:id/reponer', (req, res) => res.json(productos.reponer(id(req), req.body || {})));
router.delete('/:id', (req, res) => res.json(productos.eliminar(id(req))));

module.exports = router;
