'use strict';
// Express 4 no captura promesas rechazadas: sin esto, un error en un handler async tumba el servidor.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
module.exports = { wrap };
