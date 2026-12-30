// Le carnet : toutes les sorties, avec leur bilan et leurs remarques.
import { api } from '../api.js';
import { isParent, loadDetail } from '../state.js';
import { $, busy, confirmBox, day, dialog, duration, esc, glyph, icon, km, plural, tagPicker, TAGS, today, toast } from '../ui.js';
import { apply, isMe, lessonHref, refresh, remarksList, wireRemarks } from '../learner.js';
import { flushDrives, removeWaitingDrive, waitingDrives } from '../outbox.js';

const PAGE = 30;
const shown = new Map();

export async function render(root, id) {
  const d = await loadDetail(id);
  const { stats } = d;
  const p = isParent();
  const pending = p ? waitingDrives().filter((x) => x.learner === id) : [];
  const byDrive = Map.groupBy(d.remarks, (r) => r.drive || null);
  const loose = byDrive.get(null) || [];
  const tagCounts = new Map();
  for (const x of d.drives) for (const t of x.tags) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
  const tags = [...tagCounts.entries()].filter(([t]) => Object.hasOwn(TAGS, t)).sort((a, b) => b[1] - a[1]);
  const allMonths = Map.groupBy(d.drives, (x) => x.date.slice(0, 7));
  const renderDrives = () => {
    const limit = shown.get(id) || PAGE;
    const months = [...Map.groupBy(d.drives.slice(0, limit), (x) => x.date.slice(0, 7)).entries()];
    const rest = d.drives.length - limit;
    return `${months.map(([k, list]) => month(d, list, allMonths.get(k), p, byDrive)).join('')}${rest > 0 ? `<p><button type="button" class="btn" data-more>Voir les sorties précédentes (${rest})</button></p>` : ''}`;
  };
  root.innerHTML = `<div class="spread"><h1 class="h1">Le carnet</h1><div class="row">${p ? `<a class="btn btn-main" href="#/l/${id}/drive">${icon('plus')}Noter une sortie</a>` : ''}${d.drives.length ? `<a class="btn" href="api/learners/${id}/drives.csv" download>${icon('download')}Exporter (tableur)</a>` : ''}</div></div>
    ${pending.length ? pendingSection(pending) : ''}
    ${
      d.drives.length
        ? `<p>${plural(stats.drives, 'sortie')}, ${km(stats.km)}${stats.minutes ? `, ${duration(stats.minutes)} au volant` : ''}.</p>
      ${tags.length ? `<section class="stack" style="gap:.6rem"><h2 class="h3">Conditions déjà rencontrées</h2><ul class="row">${tags.map(([t, n]) => `<li class="tag">${TAGS[t]} : ${plural(n, 'sortie')}</li>`).join('')}</ul></section>` : ''}
      <div data-drives>${renderDrives()}</div>`
        : `<p>${isMe() ? 'Tes sorties apparaîtront ici.' : 'Chaque sortie notée apparaît ici, avec sa durée, ses kilomètres et tes remarques.'}</p>`
    }
    ${loose.length ? `<section class="sec" style="border-top:1px solid var(--line);padding-top:1.3rem"><h2 class="h2">Remarques hors sortie</h2>${remarksList(loose.slice(0, 30), { d })}</section>` : ''}`;
  wireRemarks(root, d);
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-more]')) {
      shown.set(id, (shown.get(id) || PAGE) + PAGE);
      $('[data-drives]', root).innerHTML = renderDrives();
      return;
    }
    const pendingEl = e.target.closest('[data-pending]');
    if (pendingEl && p) {
      const pid = pendingEl.dataset.pending;
      if (e.target.closest('[data-retry]')) {
        return busy(e.target.closest('[data-retry]'), async () => {
          const n = await flushDrives();
          window.dispatchEvent(new CustomEvent('l2d:network'));
          if (n) toast(`${plural(n, 'sortie enregistrée', 'sorties enregistrées')}.`);
          else toast('Toujours impossible d’envoyer pour le moment.', { kind: 'error' });
          refresh();
        });
      }
      if (e.target.closest('[data-drop-pending]') && (await confirmBox('Supprimer cette sortie en attente ? Elle sera perdue définitivement.', 'Supprimer'))) {
        removeWaitingDrive(pid);
        window.dispatchEvent(new CustomEvent('l2d:network'));
        refresh();
      }
      return;
    }
    const li = e.target.closest('[data-drive]');
    const x = li && d.drives.find((y) => y.id === li.dataset.drive);
    if (!x) return;
    if (e.target.closest('[data-comment-drive]')) return commentDrive(x);
    if (!p) return;
    if (e.target.closest('[data-edit]')) edit(x);
    if (e.target.closest('[data-del]') && (await confirmBox('Supprimer cette sortie et ses remarques ? Les niveaux donnés ce jour-là sont annulés.', 'Supprimer'))) busy(li, async () => apply(await api.del(`/drives/${x.id}`)));
  });
}

const pendingSection = (list) => `<section class="sec" data-outbox><h2 class="h2">${plural(list.length, 'sortie en attente', 'sorties en attente')}</h2><p class="muted">Ces sorties ne sont pas encore enregistrées sur le serveur. Ne les note pas une deuxième fois.</p><ul class="drives">${list.map((item) => {
  const b = item.body;
  const meta = [b.minutes && duration(Number(String(b.minutes).replace(',', '.')) || 0), b.km && km(Number(String(b.km).replace(',', '.')) || 0), ...(b.tags || []).map((t) => TAGS[t]?.toLowerCase()).filter(Boolean)].filter(Boolean).join(', ');
  return `<li data-pending="${esc(b.id)}"><h3 class="h2">${esc(day(b.date))}</h3>${meta ? `<p class="muted">${esc(meta)}</p>` : ''}${b.note ? `<p class="said">${esc(b.note)}</p>` : ''}${item.error ? `<p class="notice">${esc(item.error)}</p>` : '<p class="muted small">En attente de réseau.</p>'}<div class="row"><button type="button" class="btn btn-sm" data-retry>Réessayer</button><button type="button" class="btn btn-sm btn-ghost danger" data-drop-pending>Supprimer</button></div></li>`;
}).join('')}</ul></section>`;

const sum = (list, k) => list.reduce((n, x) => n + (x[k] || 0), 0);
const month = (d, list, all, p, byDrive) => {
  const total = [plural(all.length, 'sortie'), sum(all, 'km') && km(sum(all, 'km')), sum(all, 'minutes') && duration(sum(all, 'minutes'))].filter(Boolean).join(', ');
  return `<section class="sec"><h2 class="h2 month">${esc(new Date(`${list[0].date}T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))}</h2><p class="muted">${total}</p><ul class="drives">${list.map((x) => entry(d, x, p, byDrive)).join('')}</ul></section>`;
};

const entry = (d, x, p, byDrive) => {
  const all = byDrive.get(x.id) || [];
  const remarks = all.filter((r) => r.text);
  const marks = all.filter((r) => !r.text);
  return `<li data-drive="${esc(x.id)}"><div class="spread"><h3 class="h2">${esc(day(x.date))}</h3>${p ? `<span class="tools"><button type="button" class="icon-btn" data-edit aria-label="Modifier la sortie">${icon('pencil')}</button><button type="button" class="icon-btn" data-del aria-label="Supprimer la sortie">${icon('trash')}</button></span>` : ''}</div>
    <p class="muted">${esc([x.minutes && duration(x.minutes), x.km && km(x.km), ...x.tags.map((t) => TAGS[t].toLowerCase()), x.author && `avec ${x.author}`].filter(Boolean).join(', '))}</p>
    ${x.note ? `<p class="said">${esc(x.note)}</p>` : ''}${remarks.length ? remarksList(remarks, { d, dated: false }) : ''}
    ${marks.length ? `<ul class="marks">${marks.map((r) => `<li>${glyph(r.level)}${r.lesson ? `<a href="${lessonHref(d, r.lesson)}">${esc(r.title)}</a>` : esc(r.title)}</li>`).join('')}</ul>` : ''}
    <div><button type="button" class="btn btn-sm" data-comment-drive>${icon('plus')}${isMe() ? 'Ajouter mon ressenti' : 'Ajouter un commentaire'}</button></div></li>`;
};

function commentDrive(x) {
  const box = dialog(
    `<h2 class="h2">${isMe() ? 'Ton ressenti sur la sortie' : 'Commenter la sortie'}</h2><p class="muted">${esc(day(x.date))}</p><form class="stack"><label class="field"><span>Commentaire</span><textarea name="text" maxlength="2000" required placeholder="Ce qui s’est bien passé, ou ce qui t’a semblé difficile."></textarea></label><button class="btn btn-main">Enregistrer</button></form>`,
    'Commenter la sortie',
    { keep: true }
  );
  $('form', box).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    if (!f.text.trim()) return toast('Écris un commentaire.');
    busy($('.btn-main', box), async () => {
      const next = await api.post(`/drives/${x.id}/remarks`, f);
      box.close();
      apply(next);
      toast('Enregistré.');
    });
  });
}

function edit(x) {
  const box = dialog(
    `<h2 class="h2">Modifier la sortie</h2><form class="stack"><div class="fields"><label class="field"><span>Date</span><input type="date" name="date" max="${today()}" required value="${esc(x.date)}"></label><label class="field"><span>Durée (minutes)</span><input name="minutes" inputmode="numeric" value="${esc(x.minutes ?? '')}"></label><label class="field"><span>Kilomètres</span><input name="km" inputmode="decimal" value="${esc(x.km ?? '')}"></label></div>${tagPicker(x.tags)}
    <label class="field"><span>Bilan</span><textarea name="note" maxlength="3000">${esc(x.note)}</textarea></label><p class="muted small">Une remarque se corrige avec son crayon, un niveau sur la page de sa leçon.</p><button class="btn btn-main">Enregistrer</button></form>`,
    'Modifier la sortie',
    { keep: true }
  );
  $('form', box).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    busy($('.btn-main', box), async () => {
      const next = await api.patch(`/drives/${x.id}`, { ...Object.fromEntries(f), tags: f.getAll('tags') });
      box.close();
      apply(next);
      toast('Sortie enregistrée.');
    });
  });
}
