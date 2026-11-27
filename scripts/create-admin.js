'use strict';
// Uso:  npm run create-admin -- "Nombre Apellido" usuario "Área"
// Pide la contraseña por consola (no queda en el historial). Crea el administrador o promueve uno existente.
require('dotenv').config();
const readline = require('readline');
const bcrypt = require('bcryptjs');
const { loadConfig } = require('../src/config');
const { createPool, makeDb, describeDbError } = require('../src/db');
const { seedDefaults } = require('../src/seed');
const { migrate } = require('../src/migrate');
const { passwordProblem, normalizeUsername, USERNAME_RE, USERNAME_HINT } = require('../src/lib/validate');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

(async () => {
  const [name, usernameRaw, departmentRaw] = process.argv.slice(2);
  if (!name || !usernameRaw) {
    console.error('Uso: npm run create-admin -- "Sebastian Restrepo" srestrepo "TIC"');
    process.exit(1);
  }
  const username = normalizeUsername(usernameRaw);
  if (!USERNAME_RE.test(username)) {
    console.error(`Nombre de usuario no válido. ${USERNAME_HINT}`);
    process.exit(1);
  }
  const department = (departmentRaw || 'TIC').trim().slice(0, 120);
  const config = loadConfig({ ...process.env, JWT_SECRET: process.env.JWT_SECRET || 'x'.repeat(32) });
  const db = makeDb(createPool(config.db));
  try {
    try {
      await db.query('SELECT 1');
    } catch (e) {
      throw new Error(describeDbError(e, config.db));
    }
    await migrate(db);
    await seedDefaults(db);
    const [rows] = await db.query('SELECT id FROM users WHERE username = ?', [username]);
    const password = process.env.ADMIN_PASSWORD || (await askHidden('La contraseña del administrador: '));
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    const hash = await bcrypt.hash(password, 10);
    if (rows.length) {
      await db.query("UPDATE users SET role='admin', active=1, password=? WHERE id=?", [hash, rows[0].id]);
      console.log(`Usuario existente promovido a administrador: ${username}`);
    } else {
      await db.query(
        "INSERT INTO users (name,username,password,department,role,privacy_accepted_at) VALUES (?,?,?,?,'admin',?)",
        [name.trim(), username, hash, department, new Date()]
      );
      console.log(`Administrador creado. Inicia sesión con el usuario: ${username}`);
    }
  } catch (e) {
    console.error('Error:', e.message || describeDbError(e, config.db));
    process.exitCode = 1;
  } finally {
    await db.close().catch(() => {});
  }
})();
