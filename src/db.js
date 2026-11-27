'use strict';
const mysql = require('mysql2/promise');

// Todas las fechas se guardan y leen en UTC; el navegador las muestra en la hora local.
// Las columnas DATE se devuelven como texto 'YYYY-MM-DD' para evitar desfases de un día.
function createPool(cfg) {
  const pool = mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    waitForConnections: true,
    connectionLimit: 10,
    timezone: 'Z',
    dateStrings: ['DATE']
  });
  pool.on('connection', (conn) => {
    conn.query("SET time_zone = '+00:00'", (err) => {
      if (err) console.error('No se pudo fijar la zona horaria de la sesión MySQL:', err.message);
    });
  });
  return pool;
}

// Envuelve el pool con una interfaz mínima: db.query(sql, params) y db.tx(fn).
// Se usa pool.query (y no execute) para que LIMIT/OFFSET y "IN (?)" funcionen sin sorpresas.
function makeDb(pool) {
  return {
    query: (sql, params) => pool.query(sql, params),
    async tx(fn) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const result = await fn({ query: (sql, params) => conn.query(sql, params) });
        await conn.commit();
        return result;
      } catch (e) {
        try {
          await conn.rollback();
        } catch (_) {
          /* ignorar */
        }
        throw e;
      } finally {
        conn.release();
      }
    },
    close: () => (pool.end ? pool.end() : undefined)
  };
}

// Convierte los errores de conexión de MySQL en un mensaje claro con qué revisar.
// En Windows, "localhost" apunta a ::1 y a 127.0.0.1; si ambos fallan, Node lanza un AggregateError SIN mensaje.
function describeDbError(e, cfg = {}) {
  const inner = Array.isArray(e && e.errors) && e.errors.length ? e.errors[0] : null;
  const code = (e && e.code) || (inner && inner.code) || '';
  const where = `${cfg.host || 'localhost'}:${cfg.port || 3306}`;
  switch (code) {
    case 'ECONNREFUSED':
      return `No hay un servidor MySQL escuchando en ${where}.\n` +
        '  • Verifica que MySQL esté encendido: abre "Servicios" de Windows (services.msc), busca "MySQL80" (o "MySQL") y dale Iniciar.\n' +
        '    O en PowerShell como administrador:  net start MySQL80\n' +
        '  • Si MySQL usa otro puerto, cámbialo en DB_PORT del archivo .env.\n' +
        '  • Si sigue fallando, prueba DB_HOST=127.0.0.1 en el .env.';
    case 'ETIMEDOUT':
    case 'ENOTFOUND':
    case 'EHOSTUNREACH':
      return `No se pudo llegar al servidor MySQL en ${where}. Revisa DB_HOST y DB_PORT en el archivo .env.`;
    case 'ER_ACCESS_DENIED_ERROR':
      return `MySQL rechazó el usuario o la contraseña (usuario "${cfg.user || ''}"). Revisa DB_USER y DB_PASSWORD en el archivo .env ` +
        '(deben ser los mismos con los que entras a MySQL Workbench).';
    case 'ER_BAD_DB_ERROR':
      return `La base de datos "${cfg.database || ''}" no existe. Créala ejecutando database.sql:\n` +
        '  • Con XAMPP:  cmd /c "C:\\xampp\\mysql\\bin\\mysql.exe -u root < database.sql"\n' +
        '  • O ábrelo en MySQL Workbench y ejecútalo completo (⚡).';
    case 'ER_NO_SUCH_TABLE':
      return 'Faltan tablas en la base de datos. Ejecuta database.sql:\n' +
        '  • Con XAMPP:  cmd /c "C:\\xampp\\mysql\\bin\\mysql.exe -u root < database.sql"\n' +
        '  • O ábrelo en MySQL Workbench y ejecútalo completo (⚡).';
    case 'ER_NOT_SUPPORTED_AUTH_MODE':
      return 'El método de autenticación del usuario de MySQL no es compatible. Usa MySQL 8 con un usuario "caching_sha2_password" o "mysql_native_password".';
    default: {
      const msg = (e && e.message) || (inner && inner.message) || '';
      return msg ? `${msg}${code ? ` (${code})` : ''}` : `Error desconocido${code ? ` (${code})` : ''}: ${String(e)}`;
    }
  }
}

module.exports = { createPool, makeDb, describeDbError };
