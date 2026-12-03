const router = require('express').Router();
const productos = require('../services/productos');
const lotes = require('../services/lotes');

const id = (req) => Number(req.params.id);

router.get('/', (req, res) => res.json(productos.listar()));
router.get('/:id/lotes', (req, res) => res.json(lotes.listar(id(req))));
router.post('/:id/lotes', (req, res) => res.status(201).json(lotes.registrar(id(req), req.body || {})));
router.post('/:id/lotes/:loteId/merma', (req, res) =>
  res.json(lotes.retirarMerma(id(req), Number(req.params.loteId), req.body || {})));
router.get('/:id', (req, res) => res.json(productos.obtenerOFallar(id(req))));
router.post('/', (req, res) => res.status(201).json(productos.crear(req.body || {})));
router.put('/:id', (req, res) => res.json(productos.actualizar(id(req), req.body || {})));
router.delete('/:id', (req, res) => res.json(productos.eliminar(id(req))));

module.exports = router;
