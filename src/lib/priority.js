'use strict';
// RF-008: prioridad sugerida a partir de impacto y urgencia (matriz 3x3 repartida en los niveles activos).
const IMPACTS = ['Bajo', 'Medio', 'Alto'];
const URGENCIES = ['Baja', 'Media', 'Alta'];

function suggestPriority(impact, urgency, priorities /* activas, ordenadas por level ASC */) {
  const score = IMPACTS.indexOf(impact) + 1 + (URGENCIES.indexOf(urgency) + 1); // 2..6
  const n = priorities.length;
  const idx = Math.min(n - 1, Math.floor(((score - 2) * n) / 5));
  return priorities[Math.max(0, idx)];
}
module.exports = { IMPACTS, URGENCIES, suggestPriority };
