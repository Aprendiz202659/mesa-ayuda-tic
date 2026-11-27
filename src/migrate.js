'use strict';
// Actualiza en el arranque una base creada con la v2.0/v2.1 (inicio de sesión con correo)
// al esquema v2.2 (inicio con nombre de usuario). Es idempotente: si la columna ya existe, no hace nada.
// A cada usuario existente se le asigna como usuario la parte de su correo antes de la "@"
// (ej.: juan.perez@empresa.com → juan.perez). Si se repite, se le añade un número.
const { USERNAME_RE } = require('./lib/validate');

function usernameFromEmail(email, taken) {
  let base = String(email || '').split('@')[0].toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9._-]/g, '').slice(0, 26);
  if (base.length < 3) base = (base + 'usuario').slice(0, 26);
  let candidate = base;
  for (let i = 2; taken.has(candidate) || !USERNAME_RE.test(candidate); i++) candidate = `${base}${i}`;
  taken.add(candidate);
  return candidate;
}

async function hasUsernameColumn(db) {
  try {
    await db.query('SELECT username FROM users LIMIT 1');
    return true;
  } catch (e) {
    if (e.code === 'ER_BAD_FIELD_ERROR' || /no such column/i.test(e.message)) return false;
    throw e;
  }
}

async function migrate(db, log = console.log) {
  if (await hasUsernameColumn(db)) return [];
  log('Actualizando la tabla de usuarios: se agrega el inicio de sesión con nombre de usuario…');
  try {
    await db.query('ALTER TABLE users ADD COLUMN username VARCHAR(30) NULL AFTER name');
  } catch (e) {
    if (e.code === 'ER_TABLEACCESS_DENIED_ERROR' || e.code === 'ER_SPECIFIC_ACCESS_DENIED_ERROR' || e.code === 'ER_DBACCESS_DENIED_ERROR') {
      throw new Error('El usuario de MySQL no tiene permiso ALTER. Ejecuta la aplicación una vez con un usuario administrador de MySQL (o root) para que actualice la tabla users.');
    }
    throw e;
  }
  const [rows] = await db.query('SELECT id, email FROM users ORDER BY id');
  const taken = new Set();
  const assigned = [];
  for (const r of rows) {
    const username = usernameFromEmail(r.email, taken);
    await db.query('UPDATE users SET username = ? WHERE id = ?', [username, r.id]);
    assigned.push({ email: r.email, username });
  }
  await db.query('ALTER TABLE users MODIFY username VARCHAR(30) NOT NULL');
  await db.query('ALTER TABLE users ADD UNIQUE KEY uq_users_username (username)');
  await db.query('ALTER TABLE users MODIFY email VARCHAR(160) NULL');
  if (assigned.length) {
    log('Usuarios existentes (inicien sesión con el nombre de usuario de la derecha; la contraseña no cambia):');
    for (const a of assigned) log(`  ${a.email}  →  ${a.username}`);
  }
  log('Tabla de usuarios actualizada.');
  return assigned;
}

module.exports = { migrate, usernameFromEmail };
