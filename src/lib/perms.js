'use strict';
// Quién ve y quién puede hacer qué sobre un ticket (RF-002, RF-010, RN-004, RN-007, RN-009).
//  - solicitante: solo sus tickets.
//  - tecnico:     los asignados a él, los que no tienen técnico (cola) y los que él mismo creó.
//  - admin/lider: todos. El líder supervisa: lee, asigna, comenta y ve reportes.
function visibility(user) {
  switch (user.role) {
    case 'solicitante':
      return { sql: 't.user_id = ?', params: [user.id] };
    case 'tecnico':
      return { sql: '(t.technician_id = ? OR t.technician_id IS NULL OR t.user_id = ?)', params: [user.id, user.id] };
    default:
      return { sql: '1=1', params: [] };
  }
}

function canView(user, t) {
  if (user.role === 'solicitante') return t.user_id === user.id;
  if (user.role === 'tecnico') return t.technician_id === user.id || t.technician_id == null || t.user_id === user.id;
  return true;
}

function permissions(user, t) {
  const closed = t.status === 'Cerrado';
  const isOwner = t.user_id === user.id;
  const isAdmin = user.role === 'admin';
  const isLider = user.role === 'lider';
  const isTec = user.role === 'tecnico';
  return {
    manage: !closed && (isAdmin || (isTec && (t.technician_id === user.id || t.technician_id == null))),
    assign: !closed && (isAdmin || isLider),
    assignSelf: !closed && isTec && t.technician_id == null,
    comment: !closed,
    internalNote: user.role !== 'solicitante',
    attach: !closed,
    reopen:
      (t.status === 'Resuelto' || closed) && (isOwner || isAdmin || isLider || (isTec && t.technician_id === user.id))
  };
}

module.exports = { visibility, canView, permissions };
