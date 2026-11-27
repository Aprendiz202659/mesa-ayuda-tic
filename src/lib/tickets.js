'use strict';
const { ApiError } = require('./errors');
const { canView } = require('./perms');

const STATUSES = ['Nuevo', 'Asignado', 'En proceso', 'En espera del usuario', 'Resuelto', 'Cerrado', 'Reabierto'];
// Estados que un técnico puede fijar manualmente. "Nuevo" y "Reabierto" los fija el sistema.
const MANAGE_STATUSES = ['Asignado', 'En proceso', 'En espera del usuario', 'Resuelto', 'Cerrado'];
const OPEN_STATUSES = ['Nuevo', 'Asignado', 'En proceso', 'En espera del usuario', 'Reabierto'];

const TICKET_FROM = ` FROM tickets t
  JOIN users u ON u.id = t.user_id
  JOIN categories c ON c.id = t.category_id
  JOIN categories sc ON sc.id = t.subcategory_id
  JOIN priorities p ON p.id = t.priority_id
  LEFT JOIN users tech ON tech.id = t.technician_id`;

const LIST_SELECT = `SELECT t.id, t.code, t.title, t.status, t.impact, t.urgency, t.department, t.location,
  t.user_id, t.technician_id, t.category_id, t.subcategory_id, t.priority_id, t.reopen_count,
  t.created_at, t.updated_at, t.assigned_at, t.resolved_at, t.closed_at,
  c.name AS category, sc.name AS subcategory, p.name AS priority, p.level AS priority_level,
  u.name AS requester, u.username AS requester_username, u.email AS requester_email, tech.name AS technician`;

const DETAIL_SELECT = `SELECT t.id, t.code, t.title, t.description, t.solution, t.status, t.impact, t.urgency,
  t.department, t.location, t.contact, t.user_id, t.technician_id, t.category_id, t.subcategory_id, t.priority_id,
  t.reopen_count, t.created_at, t.updated_at, t.assigned_at, t.resolved_at, t.closed_at, t.closed_by,
  c.name AS category, sc.name AS subcategory, p.name AS priority, p.level AS priority_level,
  u.name AS requester, u.username AS requester_username, u.email AS requester_email, tech.name AS technician`;

const ticketCode = (id) => `TIC-${String(id).padStart(6, '0')}`;

async function loadTicket(ex, id) {
  const [rows] = await ex.query(`${DETAIL_SELECT} ${TICKET_FROM} WHERE t.id = ?`, [id]);
  return rows[0] || null;
}

// Si el ticket no existe o el usuario no puede verlo, responde 404 (no revela que existe).
async function getVisibleTicket(db, user, rawId) {
  const id = Number(rawId);
  const t = Number.isInteger(id) && id > 0 ? await loadTicket(db, id) : null;
  if (!t || !canView(user, t)) throw new ApiError(404, 'Ticket no encontrado.');
  return t;
}

module.exports = {
  STATUSES,
  MANAGE_STATUSES,
  OPEN_STATUSES,
  TICKET_FROM,
  LIST_SELECT,
  DETAIL_SELECT,
  ticketCode,
  loadTicket,
  getVisibleTicket
};
