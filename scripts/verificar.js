'use strict';
// Comprueba la conexión a MySQL y que exista al menos un administrador. Uso: npm run verificar
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { loadConfig } = require('../src/config');
const { createPool, makeDb, describeDbError } = require('../src/db');

(async () => {
  let config;
  try { config = loadConfig(); } catch (e) { console.error(`ERROR en el .env: ${e.message}`); process.exit(1); }
  const db = makeDb(createPool(config.db));
  try {
    await db.query('SELECT 1');
    const [rows] = await db.query("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND active=1");
    const admins = Number(rows[0].n);
    console.log(`OK: conexión a MySQL correcta (base "${config.db.database}").`);
    if (!admins) {
      console.error('FALTA: no hay ningún administrador. Créalo con:  npm run create-admin -- "Tu Nombre" admin "TIC"');
      process.exitCode = 2;
    } else console.log(`OK: ${admins} administrador(es) activo(s).`);
  } catch (e) {
    console.error(`ERROR: ${describeDbError(e, config.db)}`);
    process.exitCode = 1;
  } finally {
    await db.close().catch(() => {});
  }
})();
