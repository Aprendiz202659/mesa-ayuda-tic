require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2/promise');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'mesa_ayuda_tic',
  waitForConnections: true,
  connectionLimit: 10
});
const SECRET = process.env.JWT_SECRET || 'desarrollo_cambiar_esta_clave';

console.log('DB_HOST recibido:', JSON.stringify(process.env.DB_HOST));

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Debes iniciar sesión.' });
  try { req.user = jwt.verify(token, SECRET); next(); }
  catch { return res.status(401).json({ error: 'Sesión vencida. Inicia sesión nuevamente.' }); }
}
function roles(...allowed) {
  return (req, res, next) => allowed.includes(req.user.role)
    ? next() : res.status(403).json({ error: 'No tienes permisos para esta acción.' });
}
async function notify(userId, ticketId, message) {
  await pool.execute('INSERT INTO notifications (user_id,ticket_id,message) VALUES (?,?,?)',
    [userId, ticketId, message]);
}
function ticketCode(id) { return `TIC-${String(id).padStart(6, '0')}`; }

app.get('/api/health', async (req,res) => {
  try { await pool.query('SELECT 1'); res.json({ok:true, database:'conectada'}); }
  catch(e) { res.status(500).json({ok:false,error:'No se pudo conectar con MySQL',detail:e.message}); }
});

// Registro público: crea solicitantes. Los técnicos y administradores se crean desde MySQL.
app.post('/api/register', async (req,res) => {
  try {
    const {name,email,password,department=''} = req.body;
    if (!name || !email || !password || password.length < 6)
      return res.status(400).json({error:'Completa nombre, correo y contraseña (mínimo 6 caracteres).'});
    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute(
      'INSERT INTO users (name,email,password,department,role) VALUES (?,?,?,?,?)',
      [name.trim(),email.trim().toLowerCase(),hash,department,'solicitante']);
    res.status(201).json({message:'Cuenta creada. Ya puedes iniciar sesión.',id:result.insertId});
  } catch(e) {
    res.status(400).json({error:e.code==='ER_DUP_ENTRY'?'Ese correo ya está registrado.':'No se pudo crear la cuenta.'});
  }
});
app.post('/api/login', async (req,res) => {
  const {email,password} = req.body;
  const [rows] = await pool.execute('SELECT * FROM users WHERE email=?',[String(email||'').toLowerCase()]);
  if (!rows.length || !(await bcrypt.compare(password||'',rows[0].password)))
    return res.status(401).json({error:'Correo o contraseña incorrectos.'});
  const u=rows[0], user={id:u.id,name:u.name,email:u.email,department:u.department,role:u.role};
  const token=jwt.sign(user,SECRET,{expiresIn:'12h'});
  res.json({token,user});
});
app.get('/api/me',auth,(req,res)=>res.json({user:req.user}));

app.post('/api/tickets',auth,async(req,res)=>{
  try {
    const {category,subcategory,description,priority='Media',department='',location=''}=req.body;
    if(!category||!subcategory||!description?.trim()) return res.status(400).json({error:'Completa categoría, tipo y descripción.'});
    const [r]=await pool.execute(
      'INSERT INTO tickets (user_id,department,location,category,subcategory,description,priority) VALUES (?,?,?,?,?,?,?)',
      [req.user.id,department||req.user.department,location,category,subcategory,description.trim(),priority]);
    const code=ticketCode(r.insertId);
    await pool.execute('UPDATE tickets SET code=? WHERE id=?',[code,r.insertId]);
    const [techs]=await pool.execute("SELECT id FROM users WHERE role IN ('tecnico','admin')");
    for(const t of techs) await notify(t.id,r.insertId,`Nuevo requerimiento ${code}: ${category} / ${subcategory}.`);
    res.status(201).json({message:'Requerimiento registrado correctamente.',code});
  } catch(e){res.status(500).json({error:'No se pudo registrar el ticket.'});}
});

const ticketSelect = `SELECT t.*, u.name AS requester, u.email AS requester_email,
  tech.name AS technician FROM tickets t JOIN users u ON u.id=t.user_id
  LEFT JOIN users tech ON tech.id=t.technician_id`;
app.get('/api/tickets',auth,async(req,res)=>{
  try {
    let sql=ticketSelect, params=[];
    if(req.user.role==='solicitante'){sql+=' WHERE t.user_id=?';params=[req.user.id];}
    sql+=' ORDER BY t.created_at DESC';
    const [rows]=await pool.execute(sql,params);res.json(rows);
  }catch(e){res.status(500).json({error:'No se pudieron consultar los tickets.'});}
});
app.patch('/api/tickets/:id',auth,roles('tecnico','admin'),async(req,res)=>{
  const id=Number(req.params.id);
  const {status,solution,technician_id}=req.body;
  const [rows]=await pool.execute('SELECT * FROM tickets WHERE id=?',[id]);
  if(!rows.length)return res.status(404).json({error:'Ticket no encontrado.'});
  const t=rows[0];
  const nextStatus=status||t.status;
  if(['Resuelto','Cerrado'].includes(nextStatus)&&!String(solution||t.solution||'').trim())
    return res.status(400).json({error:'Debes describir la solución antes de resolver o cerrar el ticket.'});
  const techId=technician_id===undefined?(t.technician_id||req.user.id):technician_id;
  const resolvedAt=['Resuelto','Cerrado'].includes(nextStatus)?new Date():null;
  await pool.execute(
    'UPDATE tickets SET status=?,solution=?,technician_id=?,resolved_at=COALESCE(?,resolved_at) WHERE id=?',
    [nextStatus,solution===undefined?t.solution:solution,techId,resolvedAt,id]);
  await notify(t.user_id,id,`El ticket ${t.code} cambió a "${nextStatus}".${solution?` Solución: ${solution}`:''}`);
  res.json({message:'Ticket actualizado correctamente.'});
});
app.get('/api/notifications',auth,async(req,res)=>{
  const [rows]=await pool.execute(
    `SELECT n.*,t.code FROM notifications n JOIN tickets t ON t.id=n.ticket_id
     WHERE n.user_id=? ORDER BY n.created_at DESC LIMIT 50`,[req.user.id]);
  res.json(rows);
});
app.patch('/api/notifications/:id/read',auth,async(req,res)=>{
  await pool.execute('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?',[req.params.id,req.user.id]);
  res.json({message:'Notificación marcada como leída.'});
});
app.get('/api/users',auth,roles('tecnico','admin'),async(req,res)=>{
  const [rows]=await pool.execute("SELECT id,name,email,role,department FROM users WHERE role IN ('tecnico','admin') ORDER BY name");
  res.json(rows);
});
app.get('/api/stats',auth,roles('tecnico','admin'),async(req,res)=>{
  const [rows]=await pool.query(`SELECT status,COUNT(*) total FROM tickets GROUP BY status`);
  const [cats]=await pool.query(`SELECT category,COUNT(*) total FROM tickets GROUP BY category ORDER BY total DESC`);
  const [total]=await pool.query('SELECT COUNT(*) total FROM tickets');
  res.json({total:total[0].total,byStatus:rows,byCategory:cats});
});
app.post('/api/maintenance',auth,roles('tecnico','admin'),async(req,res)=>{
  const x=req.body;
  if(!x.kind||!x.equipment)return res.status(400).json({error:'Tipo y equipo son obligatorios.'});
  const [r]=await pool.execute(
    `INSERT INTO maintenance (kind,equipment,inventory_code,department,responsible,technician_id,scheduled_date,description,diagnosis,procedure_done,result,next_date)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [x.kind,x.equipment,x.inventory_code||'',x.department||'',x.responsible||'',req.user.id,x.scheduled_date||null,x.description||'',x.diagnosis||'',x.procedure_done||'',x.result||'',x.next_date||null]);
  res.status(201).json({message:'Mantenimiento registrado.',id:r.insertId});
});
app.get('/api/maintenance',auth,roles('tecnico','admin'),async(req,res)=>{
  const [rows]=await pool.query(`SELECT m.*,u.name technician FROM maintenance m LEFT JOIN users u ON u.id=m.technician_id ORDER BY m.created_at DESC`);
  res.json(rows);
});

app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
const port=process.env.PORT||3000;
app.listen(port,()=>console.log(`Mesa de Ayuda TIC disponible en http://localhost:${port}`));
