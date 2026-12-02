const router = require('express').Router();
const decisiones = require('../services/decisiones');

router.post('/analizar', (req, res) => res.json(decisiones.calcular(req.body || {})));

module.exports = router;
