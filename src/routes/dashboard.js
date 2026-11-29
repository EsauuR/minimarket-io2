const router = require('express').Router();
const dashboard = require('../services/dashboard');

router.get('/resumen', (req, res) => res.json(dashboard.resumen()));

module.exports = router;
