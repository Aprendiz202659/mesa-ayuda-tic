'use strict';
// Datos de demostración para ver el panel con contenido (solo desarrollo).
module.exports = async function demoSeed(db, hash) {
  const [u] = await db.query("INSERT INTO users (name,username,password,role,department,phone) VALUES ('Juan Pérez','juan',?,'solicitante','Contabilidad','3001234567')", [hash]);
  const [[tecRow]] = await db.query("SELECT id FROM users WHERE role='tecnico' LIMIT 1"); const tec = tecRow.id;
  const [prios] = await db.query('SELECT id,name FROM priorities');
  const prio = (n) => prios.find((p) => p.name === n).id;
  const sub = async (cat, name) => (await db.query('SELECT s.id, s.parent_id FROM categories s JOIN categories c ON c.id=s.parent_id WHERE c.name=? AND s.name=?', [cat, name]))[0][0];
  const f = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
  const ago = (days, h = 0) => new Date(Date.now() - days * 864e5 - h * 36e5);
  const rows = [
    ['Problemas con la aplicación contable', 'Software y aplicaciones', 'Error en aplicación', 'Media', 'En proceso', ago(0, 20), tec, null],
    ['Sin conexión a la red en mi puesto', 'Redes y conectividad', 'Internet', 'Alta', 'Asignado', ago(1, 5), tec, null],
    ['Equipo no enciende', 'Hardware y equipos', 'Computador no enciende', 'Baja', 'Cerrado', ago(3), tec, 50],
    ['Instalar licencia de Office', 'Software y aplicaciones', 'Licencias', 'Media', 'Resuelto', ago(20), tec, 30],
    ['Cuenta bloqueada', 'Cuentas y accesos', 'Cuenta bloqueada', 'Alta', 'Cerrado', ago(45), tec, 90]
  ];
  let n = 0;
  for (const [title, cat, subName, pr, status, created, techId, hours] of rows) {
    const s = await sub(cat, subName);
    const end = hours ? new Date(created.getTime() + hours * 36e5) : null;
    n += 1;
    await db.query(
      `INSERT INTO tickets (code,user_id,technician_id,title,description,category_id,subcategory_id,priority_id,status,department,created_at,updated_at,assigned_at,resolved_at,closed_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [`TIC-${String(1040 + n).padStart(6, '0')}`, u.insertId, techId, title, 'Descripción de ejemplo.', s.parent_id, s.id, prio(pr), status, 'Contabilidad', f(created), f(end || created), f(created),
        end ? f(end) : null, status === 'Cerrado' && end ? f(end) : null]
    );
  }
  await db.query("INSERT INTO notifications (user_id,ticket_id,message) VALUES (?,1,'Tu ticket TIC-001041 cambió a \"En proceso\".')", [u.insertId]);
};
