'use strict';
// RF-028 / RNF-010. No debe romper la operación principal si falla el registro de auditoría.
async function audit(ex, actor, action, entity, entityId, detail) {
  try {
    await ex.query('INSERT INTO audit_log (user_id,action,entity,entity_id,detail,ip) VALUES (?,?,?,?,?,?)', [
      actor && actor.id ? actor.id : null,
      action,
      entity,
      entityId === undefined ? null : entityId,
      detail === undefined || detail === null ? null : JSON.stringify(detail).slice(0, 2000),
      String((actor && actor.ip) || '').slice(0, 64)
    ]);
  } catch (e) {
    console.error('[auditoría] no se pudo registrar:', e.message);
  }
}
const actorOf = (req) => ({ id: req.user ? req.user.id : null, ip: req.ip });
module.exports = { audit, actorOf };
