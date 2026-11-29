const router = require('express').Router();
const productos = require('../services/productos');
const inv = require('../services/inventarios');

// Análisis EOQ de todos los productos (incluye alerta PEDIR YA)
router.get('/', (req, res) => res.json(productos.listar().map(inv.analizarProducto)));

// Curva de costos en función de Q para un producto
router.get('/:id/curva', (req, res) => {
  const p = productos.obtenerOFallar(Number(req.params.id));
  res.json(inv.curvaCostos(p));
});

// Calculadora de modelos
router.post('/faltantes', (req, res) => res.json(inv.eoqFaltantes(req.body || {})));
router.post('/produccion', (req, res) => res.json(inv.eoqProduccion(req.body || {})));
router.post('/descuentos', (req, res) => res.json(inv.eoqDescuentos(req.body || {})));

module.exports = router;
