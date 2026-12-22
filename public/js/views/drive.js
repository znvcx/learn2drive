// Une sortie, sur une seule page : ce qu'on travaille, le chrono, le bilan. Le brouillon est gardé à chaque
// geste, et une sortie finie sans réseau part dès qu'il revient.
import { api } from '../api.js';
import { store } from '../store.js';
import { loadDetail, setDetail } from '../state.js';
import { $, $$, busy, confirmBox, de, dialog, esc, glyph, icon, levelPicker, steps, tagPicker, toast, today } from '../ui.js';
import { queueDrive } from '../outbox.js';
import { find, lastRemark } from '../learner.js';

const uuid = () => crypto.randomUUID?.() || '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
};

export async function render(root, id) {
  const d = await loadDetail(id);
  let draft = store.get('draft');
  if (draft?.learner !== id) {
    if (draft && !(await confirmBox('Une autre sortie n’est pas terminée. En commencer une nouvelle l’efface.', 'Commencer une nouvelle sortie'))) {
      location.hash = `#/l/${draft.learner}/drive`;
      return undefined;
    }
    draft = { learner: id, id: uuid(), date: today(), startedAt: null, minutes: '', km: '', tags: [], note: '', items: [...d.focus.rework.slice(0, 4), ...d.focus.next].slice(0, 5).map((lesson) => ({ lesson, level: null, text: '' })) };
  }
  draft.items = draft.items.filter((it) => find(d, it.lesson));
  let dirty = false;
  const save = () => {
    dirty = true;
    store.set('draft', draft);
  };

  const plan = d.advice.find((a) => !a.lesson);
  root.innerHTML = `
    <div class="stack"><a class="crumb" href="#/l/${id}">${icon('back')}Retour</a><h1 class="h1">Sortie ${esc(de(d.learner.name))}</h1></div>
    <p class="notice">C’est toi, sur le siège passager, qui remplis cette page, et seulement à l’arrêt.</p>
    <details class="panel" ${d.drives.length < 3 ? 'open' : ''}><summary class="h2">Avant de partir</summary><ul class="stack">${d.country.rules.map((r) => `<li class="check"><input type="checkbox" aria-label="Vérifié"><span>${esc(r)}</span></li>`).join('')}</ul>
      ${d.country.source ? `<p class="small muted">Source : <a href="${esc(d.country.source.url)}" target="_blank" rel="noopener noreferrer">${esc(d.country.source.label)}</a></p>` : ''}</details>
    <div class="timer"><b data-clock>0:00</b><button type="button" class="btn" data-timer></button></div>
    ${plan ? `<details class="panel"><summary class="h2">Le déroulé préparé par l’IA</summary><ul class="stack">${plan.exercises.map((x) => `<li><b>${esc(x.title)}</b><p style="white-space:pre-line">${esc(x.how)}</p></li>`).join('')}</ul></details>` : ''}
    <form class="stack" style="gap:2rem">
      <section class="stack"><h2 class="h2">Ce qu’on travaille</h2><ul class="work"></ul><div><button type="button" class="btn" data-add>${icon('plus')}Ajouter une leçon</button></div></section>
      <section class="stack"><h2 class="h2">Le bilan</h2>
        <div class="fields"><label class="field"><span>Date</span><input type="date" name="date" max="${today()}" required value="${esc(draft.date)}"></label>
          <label class="field"><span>Durée (minutes)</span><input name="minutes" inputmode="numeric" value="${esc(draft.minutes)}" placeholder="45"></label>
          <label class="field"><span>Kilomètres</span><input name="km" inputmode="decimal" value="${esc(draft.km)}" placeholder="18"></label></div>
        ${tagPicker(draft.tags)}
        <label class="field"><span>Comment ça s’est passé ?</span><textarea name="note" maxlength="3000" placeholder="Commence par ce qui a été réussi.">${esc(draft.note)}</textarea><small>${esc(d.learner.name)} lira ce bilan et tes remarques.</small></label></section>
      <div class="savebar row"><button class="btn btn-main">Enregistrer la sortie</button><button type="button" class="btn btn-ghost" data-drop>Abandonner</button></div>
    </form>`;

  const form = $('form', root);
  const work = $('.work', root);
  const paintWork = () => {
    work.innerHTML =
      draft.items
        .map((it, i) => {
          const l = find(d, it.lesson);
          const last = lastRemark(d, l.id);
          return `<li data-i="${i}"><div class="spread"><b class="h2">${esc(l.title)}</b><button type="button" class="icon-btn" data-rm aria-label="Retirer ${esc(l.title)}">${icon('x')}</button></div>
          ${last && l.level !== 'acquired' ? `<p class="muted">La dernière fois : ${esc(last.text)}</p>` : ''}
          ${l.goal || l.how ? `<details><summary>Relire la fiche</summary>${l.goal ? `<p>${esc(l.goal)}</p>` : ''}${l.how ? steps(l.how) : ''}${l.exercise ? `<p><b>Exercice.</b> ${esc(l.exercise)}</p>` : ''}</details>` : ''}
          ${levelPicker(`level-${i}`, it.level)}
          <label class="field"><span>Remarque (facultatif)</span><textarea data-text rows="1" maxlength="2000" style="min-height:3rem">${esc(it.text)}</textarea></label></li>`;
        })
        .join('') || '<li class="muted">Aucune leçon choisie. Tu peux aussi enregistrer un simple trajet.</li>';
  };
  paintWork();

  const btn = $('[data-timer]', root);
  const paintClock = () => {
    $('[data-clock]', root).textContent = draft.startedAt ? clock(Date.now() - draft.startedAt) : draft.minutes ? clock(draft.minutes * 60_000) : '0:00';
  };
  const paintTimer = () => {
    btn.innerHTML = draft.startedAt ? `${icon('stop')}Arrivés` : `${icon('play')}C’est parti`;
    btn.classList.toggle('btn-go', !draft.startedAt);
    paintClock();
  };
  paintTimer();
  const tick = setInterval(paintClock, 1000);
  const stop = () => {
    if (!draft.startedAt) return;
    draft.minutes = String(Math.max(1, Math.round((Date.now() - draft.startedAt) / 60_000)));
    draft.startedAt = null;
    form.minutes.value = draft.minutes;
  };
  btn.addEventListener('click', () => {
    if (draft.startedAt) stop();
    else draft.startedAt = Date.now() - (Number(draft.minutes) || 0) * 60_000;
    save();
    paintTimer();
  });

  form.addEventListener('input', (e) => {
    const li = e.target.closest('[data-i]');
    if (li) {
      const it = draft.items[li.dataset.i];
      if (e.target.matches('[data-text]')) it.text = e.target.value;
      else it.level = e.target.value;
    } else {
      Object.assign(draft, { date: form.date.value, minutes: form.minutes.value, km: form.km.value, note: form.note.value, tags: $$('[name=tags]:checked', form).map((c) => c.value) });
    }
    save();
  });
  work.addEventListener('click', (e) => {
    if (!e.target.closest('[data-rm]')) return;
    draft.items.splice(e.target.closest('[data-i]').dataset.i, 1);
    save();
    paintWork();
  });
  $('[data-add]', root).addEventListener('click', () => {
    const taken = new Set(draft.items.map((x) => x.lesson));
    const stages = d.lessons.filter((x) => x.depth === 0);
    const box = dialog(`<h2 class="h2">Ajouter une leçon</h2><input type="search" placeholder="Chercher : rond-point, créneau…" aria-label="Chercher une leçon">${stages.map((s) => `<section data-group><h3 class="h3">${esc(s.title)}</h3><ul class="lessons">${d.lessons.filter((x) => x.stage === s.id && x.leaf && !taken.has(x.id)).map((x) => `<li><a href="#" role="button" data-pick="${esc(x.id)}">${glyph(x.level)}<span class="lt">${esc(x.title)}</span>${icon('plus')}</a></li>`).join('')}</ul></section>`).join('')}`, 'Ajouter une leçon');
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    $('input', box).addEventListener('input', (e) => {
      const q = norm(e.target.value.trim());
      $$('[data-group]', box).forEach((g) => {
        const rows = $$('li', g);
        rows.forEach((r) => (r.hidden = !norm(r.textContent).includes(q)));
        g.hidden = rows.every((r) => r.hidden);
      });
    });
    box.addEventListener('click', (e) => {
      const a = e.target.closest('[data-pick]');
      if (!a) return;
      e.preventDefault();
      draft.items.push({ lesson: a.dataset.pick, level: null, text: '' });
      save();
      paintWork();
      box.close();
    });
  });
  $('[data-drop]', root).addEventListener('click', async () => {
    if (dirty && !(await confirmBox('Abandonner cette sortie ? Ce que tu as noté sera effacé.', 'Abandonner'))) return;
    store.set('draft', null);
    location.hash = `#/l/${id}`;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    stop();
    save();
    paintTimer();
    const body = { id: draft.id, date: draft.date, minutes: draft.minutes, km: draft.km, tags: draft.tags, note: draft.note, remarks: draft.items.filter((x) => x.level || x.text.trim()) };
    busy($('.btn-main', form), async () => {
      const before = d.focus.number;
      try {
        const next = setDetail(await api.post(`/learners/${id}/drives`, body));
        const now = find(next, next.focus.stage);
        toast(next.focus.number > before && now ? `Étape terminée. On passe à « ${now.title} ».` : 'Sortie enregistrée.');
      } catch (err) {
        if (err.status !== 0) throw err;
        if (!queueDrive(id, body)) throw new Error('Pas de réseau, et cet appareil refuse de garder la sortie. Laisse cette page ouverte et réessaie.');
        window.dispatchEvent(new CustomEvent('l2d:network'));
        toast('Pas de réseau : la sortie est gardée ici et partira toute seule.', { ms: 7000 });
      }
      store.set('draft', null);
      location.hash = `#/l/${id}`;
    });
  });
  return () => clearInterval(tick);
}
