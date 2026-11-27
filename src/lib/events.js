'use strict';
const truncate = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

async function addEvent(ex, { ticketId, userId = null, type, from = null, to = null, detail = null, internal = false }) {
  await ex.query(
    'INSERT INTO ticket_events (ticket_id,user_id,type,from_value,to_value,detail,is_internal) VALUES (?,?,?,?,?,?,?)',
    [ticketId, userId, type, from, to, detail, internal ? 1 : 0]
  );
}

async function notify(ex, userId, ticketId, message) {
  await ex.query('INSERT INTO notifications (user_id,ticket_id,message) VALUES (?,?,?)', [
    userId,
    ticketId,
    truncate(message, 480)
  ]);
}

// Notifica a varios usuarios, sin duplicados ni al autor de la acción.
async function notifyMany(ex, userIds, ticketId, message, exceptId) {
  const unique = [...new Set(userIds.filter((id) => id && id !== exceptId))];
  for (const id of unique) await notify(ex, id, ticketId, message);
}

module.exports = { addEvent, notify, notifyMany, truncate };
