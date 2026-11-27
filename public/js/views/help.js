import { html, render, icon, statusPill, priorityPill } from '../ui.js';
import { getConfig } from './shared.js';

const STATES = [
  ['Nuevo', 'Recibimos tu solicitud y espera ser asignada.'],
  ['Asignado', 'Un técnico ya es responsable de tu caso.'],
  ['En proceso', 'Estamos trabajando en ello.'],
  ['En espera del usuario', 'Necesitamos información tuya: respóndenos en el detalle.'],
  ['Resuelto', 'Aplicamos una solución. Confírmanos que funciona.'],
  ['Cerrado', 'El caso terminó. Puedes reabrirlo si el problema vuelve.'],
  ['Reabierto', 'Volvió a atenderse tras tu reapertura.']
];

export default async function help({ el }) {
  const cfg = await getConfig();
  render(el, html`
    <div class="page-title"><div><h1>Ayuda</h1><p class="muted">Guía rápida para usar la mesa de ayuda.</p></div></div>
    <div class="grid2">
      <section class="card" aria-labelledby="hHow"><h2 id="hHow">Cómo funciona</h2>
        <ol class="steps">
          <li><span><strong>Registra tu solicitud.</strong><br>Pulsa “Nueva solicitud”, elige la categoría y describe qué ocurre.</span></li>
          <li><span><strong>Recibe un número de caso.</strong><br>Lo verás en tu lista y en tus notificaciones.</span></li>
          <li><span><strong>Sigue el avance.</strong><br>Cada cambio de estado y cada comentario queda en el historial.</span></li>
          <li><span><strong>Confirma la solución.</strong><br>Si no quedó resuelto, reabre el caso indicando el motivo.</span></li>
        </ol></section>
      <section class="card" aria-labelledby="hTips"><h2 id="hTips">Para atenderte más rápido</h2>
        <ul>
          <li>Escribe un título claro: “No tengo internet en el piso 2” es mejor que “Falla”.</li>
          <li><strong>Impacto:</strong> a cuántas personas o procesos afecta.</li>
          <li><strong>Urgencia:</strong> qué tan pronto lo necesitas. Con ambos calculamos la prioridad: ${priorityPill('Baja', 1)} ${priorityPill('Media', 2)} ${priorityPill('Alta', 3)} ${priorityPill('Crítica', 4)}</li>
          <li>Adjunta una captura de pantalla del error si la tienes.</li>
        </ul>
        ${cfg.supportPhone || cfg.supportEmail ? html`<h3>Contacto directo</h3>
          ${cfg.supportPhone ? html`<p>${icon('phone', { size: 18 })} ${cfg.supportPhone}</p>` : ''}
          ${cfg.supportEmail ? html`<p>${icon('mail', { size: 18 })} <a href="mailto:${cfg.supportEmail}">${cfg.supportEmail}</a></p>` : ''}` : ''}
      </section>
    </div>
    <section class="card" aria-labelledby="hStates"><h2 id="hStates">Qué significa cada estado</h2>
      <div class="legend">${STATES.map(([s, d]) => html`<span>${statusPill(s)}</span><span>${d}</span>`)}</div></section>`);
}
