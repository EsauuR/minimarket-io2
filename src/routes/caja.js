const router = require('express').Router();
const caja = require('../services/caja');

router.get('/', (req, res) => {
  const cfg = caja.obtenerConfig();
  if (!cfg) return res.status(404).json({ error: 'No existe configuración de caja' });
  res.json(cfg);
});

router.put('/', (req, res) => res.json(caja.guardarConfig(req.body || {})));

module.exports = router;
