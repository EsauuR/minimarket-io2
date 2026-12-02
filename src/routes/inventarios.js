const router = require('express').Router();
const productos = require('../services/productos');
const inv = require('../services/inventarios');
const pedidos = require('../services/pedidos');

// Análisis EOQ de todos los productos (incluye alerta PEDIR YA y el pedido pendiente, si hay)
router.get('/', (req, res) => res.json(pedidos.conPendientes(productos.listar().map(inv.analizarProducto))));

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
