// Les nouveautés, version par version, tirées de changelog.json.
import { day, esc } from '../ui.js';

export async function render(root) {
  const res = await fetch('changelog.json').catch(() => null);
  const releases = res?.ok ? await res.json().catch(() => null) : null;
  root.innerHTML = `<h1 class="h1">Nouveautés</h1><div>${
    releases
      ? releases.map((r) => `<section class="sec log"><h2 class="h2">${r.version ? `Version ${esc(r.version)}` : 'Bientôt'}</h2><p class="muted">${esc(day(r.date, { day: 'numeric', month: 'long', year: 'numeric' }))}</p><ul>${r.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></section>`).join('')
      : '<p class="notice">Impossible de charger les nouveautés pour le moment.</p>'
  }</div>`;
}
