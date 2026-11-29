const router = require('express').Router();
const colas = require('../services/colas');

// Body: { lambda, tiempo_atencion_min, num_cajas, capacidad_maxima?, costo_cajero_hora, costo_espera_cliente_hora }
// Respuesta: { entrada, analisis (modelo detectado), optimizacion (s = 1..6) }
router.post('/analizar', (req, res) => res.json(colas.analizar(req.body || {})));

module.exports = router;
