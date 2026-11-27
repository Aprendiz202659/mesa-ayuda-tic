import { api } from '../api.js';
import { html, fmtDate, statusPill, priorityPill, fileToBase64 } from '../ui.js';

export function ticketsTable(items, { showRequester = false } = {}) {
  if (!items.length) return html`<div class="empty">No hay solicitudes para mostrar.</div>`;
  return html`<div class="table-wrap" tabindex="0" role="region" aria-label="Listado de solicitudes"><table>
    <thead><tr><th>Código</th><th>Título</th>${showRequester ? html`<th>Solicitante</th>` : ''}<th>Categoría</th><th>Prioridad</th><th>Estado</th><th>Técnico</th><th>Creado</th></tr></thead>
    <tbody>${items.map((t) => html`<tr>
      <td><a class="code" href="#/tickets/${t.id}">${t.code}</a></td>
      <td class="col-title">${t.title}</td>
      ${showRequester ? html`<td>${t.requester}</td>` : ''}
      <td>${t.category}<br><span class="muted small">${t.subcategory}</span></td>
      <td>${priorityPill(t.priority, t.priority_level)}</td>
      <td>${statusPill(t.status)}</td>
      <td>${t.technician || html`<span class="muted">Sin asignar</span>`}</td>
      <td class="nowrap">${fmtDate(t.created_at)}</td></tr>`)}</tbody></table></div>`;
}

let configCache = null;
export async function getConfig() {
  if (!configCache) configCache = await api('/config');
  return configCache;
}
export const getCatalog = (all = false) => api('/catalog', { query: all ? { all: 1 } : undefined });

// Sube archivos uno a uno. Devuelve { okCount, failed: [{ name, message }] }.
export async function uploadFiles(ticketId, files) {
  const cfg = await getConfig();
  const result = { okCount: 0, failed: [] };
  for (const file of files) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!cfg.uploadExtensions.includes(ext)) {
      result.failed.push({ name: file.name, message: `Tipo no permitido (${cfg.uploadExtensions.join(', ')}).` });
      continue;
    }
    if (file.size > cfg.maxUploadMb * 1024 * 1024) {
      result.failed.push({ name: file.name, message: `Supera ${cfg.maxUploadMb} MB.` });
      continue;
    }
    try {
      await api(`/tickets/${ticketId}/attachments`, { method: 'POST', body: { filename: file.name, data: await fileToBase64(file) } });
      result.okCount += 1;
    } catch (e) {
      result.failed.push({ name: file.name, message: e.message });
    }
  }
  return result;
}

// Prioridad sugerida: misma regla que el servidor (impacto + urgencia repartidos en los niveles activos).
export function suggestPriority(impact, urgency, priorities) {
  const score = ['Bajo', 'Medio', 'Alto'].indexOf(impact) + ['Baja', 'Media', 'Alta'].indexOf(urgency) + 2;
  const n = priorities.length;
  return priorities[Math.max(0, Math.min(n - 1, Math.floor(((score - 2) * n) / 5)))];
}
