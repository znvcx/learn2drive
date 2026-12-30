// Une sortie, sur une seule page : ce qu'on travaille, le chrono, le bilan. Le brouillon est gardé à chaque
// geste, et une sortie finie sans réseau part dès qu'il revient.
import { store } from '../store.js';
import { api } from '../api.js';
import { loadDetail, setDetail } from '../state.js';
import { $, $$, busy, confirmBox, day, de, dialog, esc, glyph, icon, levelPicker, plural, steps, tagPicker, toast, today } from '../ui.js';
import { queueDrive, sendDrive } from '../outbox.js';
import { celebrate, roadTimer } from '../scene.js';
import { aiReady, find, lastRemark, nextItems, norm, same, WAIT } from '../learner.js';

const uuid = () => crypto.randomUUID?.() || '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
};

// Au-delà, le chrono a été oublié : une durée inventée fausserait le carnet, ou serait refusée par le serveur.
const FORGOTTEN = 6 * 3600_000;
const wrong = (v, max) => String(v ?? '').trim() !== '' && !(Number(String(v).replace(',', '.')) >= 0 && Number(String(v).replace(',', '.')) <= max);

export async function render(root, id) {
  const d = await loadDetail(id);
  let draft = store.get('draft');
  if (draft?.learner !== id) {
    if (draft && !(await confirmBox('Une autre sortie n’est pas terminée. En commencer une nouvelle l’efface.', 'Commencer une nouvelle sortie'))) {
      location.hash = `#/l/${draft.learner}/drive`;
      return undefined;
    }
    draft = { learner: id, id: uuid(), date: today(), startedAt: null, minutes: '', km: '', tags: [], note: '', items: nextItems(d).map((lesson) => ({ lesson, level: null, text: '' })) };
  }
  draft.items = draft.items.filter((it) => find(d, it.lesson));
  let dirty = false;
  const save = () => {
    dirty = true;
    store.set('draft', draft);
  };

  const forgotten = () => draft.startedAt && Date.now() - draft.startedAt > FORGOTTEN;
  const forgot = forgotten();
  if (forgot) {
    draft.startedAt = null;
    draft.minutes = '';
    save();
  }
  const plan = d.advice.find((a) => !a.lesson);
  root.innerHTML = `
    <div class="stack"><a class="crumb" href="#/l/${id}">${icon('back')}Retour</a><h1 class="h1">Sortie ${esc(de(d.learner.name))}</h1></div>
    <details class="panel" ${!d.drives.length ? 'open' : ''}><summary class="h2">Avant de partir</summary><p class="notice">C’est toi, sur le siège passager, qui remplis cette page, et seulement à l’arrêt.</p><ul class="stack">${d.country.rules.map((r) => `<li><label class="check"><input type="checkbox"><span>${esc(r)}</span></label></li>`).join('')}</ul>
      ${d.country.source ? `<p class="small muted">Source : <a href="${esc(d.country.source.url)}" target="_blank" rel="noopener noreferrer">${esc(d.country.source.label)}</a></p>` : ''}</details>
    ${forgot ? '<p class="notice">Le chrono était resté en marche. Indique la durée toi-même, dans le bilan.</p>' : ''}
    <div class="stack" style="gap:.6rem">${roadTimer('<b data-clock>0:00</b><button type="button" class="btn" data-timer></button>')}<p class="muted small" data-hint></p></div>
    ${plan ? `<details class="panel"><summary class="h2">Le déroulé préparé par l’IA</summary><ul class="stack">${plan.exercises.map((x) => `<li><b>${esc(x.title)}</b><p style="white-space:pre-line">${esc(x.how)}</p></li>`).join('')}</ul></details>` : ''}
    <form class="stack" style="gap:2rem">
      <section class="stack" data-work><h2 class="h2">Ce qu’on travaille</h2><ul class="work"></ul><div><button type="button" class="btn" data-add>${icon('plus')}Ajouter une leçon</button></div></section>
      <section class="stack"><h2 class="h2">À l’arrivée</h2>
        <div class="tell"><label class="field"><span>Raconte la sortie</span><textarea name="note" maxlength="3000" placeholder="18 km sous la pluie. Les démarrages en côte passent bien, mais l’angle mort est encore oublié en reculant.">${esc(draft.note)}</textarea></label>
          <div class="spread"><small>${esc(d.learner.name)} lira ce bilan et tes remarques.</small><button type="button" class="btn btn-sm" data-read>${icon('spark')}Remplir le reste avec l’IA</button></div><p class="muted small" data-wait role="status" hidden>${WAIT}</p></div>
        <div class="fields"><label class="field"><span>Durée (minutes)</span><input name="minutes" inputmode="numeric" value="${esc(draft.minutes)}" placeholder="45"></label>
          <label class="field"><span>Kilomètres</span><input name="km" inputmode="decimal" value="${esc(draft.km)}" placeholder="18"></label></div>
        ${tagPicker(draft.tags)}
        <details><summary class="link" data-day></summary><label class="field"><span>Date de la sortie</span><input type="date" name="date" max="${today()}" value="${esc(draft.date)}"></label></details></section>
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
          return `<li data-i="${i}" class="${it.text ? 'noted' : ''}"><div class="spread"><span class="work-t">${glyph(l.level)}<b class="h2">${esc(l.title)}</b></span><button type="button" class="icon-btn" data-rm aria-label="Retirer ${esc(l.title)}">${icon('x')}</button></div>
          ${last && l.level !== 'acquired' ? `<p class="muted">La dernière fois : ${esc(last.text)}</p>` : ''}
          ${l.goal || l.how ? `<details><summary>Relire la fiche</summary>${l.goal ? `<p>${esc(l.goal)}</p>` : ''}${l.how ? steps(l.how) : ''}${l.exercise ? `<p><b>Exercice.</b> ${esc(l.exercise)}</p>` : ''}</details>` : ''}
          ${levelPicker(`level-${i}`, it.level)}
          <label class="field note"><span>Remarque (facultatif)</span><textarea data-text rows="1" maxlength="2000" style="min-height:3rem">${esc(it.text)}</textarea></label></li>`;
        })
        .join('') || '<li class="muted">Aucune leçon choisie. Tu peux aussi enregistrer un simple trajet.</li>';
  };
  paintWork();
  const paintDay = () => ($('[data-day]', root).textContent = draft.date === today() ? 'Ce n’était pas aujourd’hui ?' : `Sortie du ${day(draft.date)}`);
  paintDay();

  // Le récit remplit la page ; ce que le parent a déjà saisi n'est jamais remplacé, et rien n'est enregistré ici.
  $('[data-read]', root).addEventListener('click', (e) => {
    if (draft.note.trim().length < 10) return fix('note', 'Raconte d’abord la sortie, en une phrase ou deux. Le micro du clavier marche aussi.');
    if (!aiReady()) return undefined;
    const wait = $('[data-wait]', root);
    wait.hidden = false;
    return busy(e.currentTarget, async () => {
      const r = await api.post(`/learners/${id}/ai/debrief`, { story: draft.note, lessons: draft.items.map((x) => x.lesson) });
      // La sortie a pu être enregistrée ou abandonnée pendant l'attente.
      if (left) return;
      for (const x of r.lessons) {
        const it = draft.items.find((y) => y.lesson === x.lesson);
        if (!it) draft.items.push(x);
        else Object.assign(it, { level: it.level || x.level, text: it.text || x.text });
      }
      if (!String(draft.km).trim() && r.km) form.km.value = draft.km = String(r.km).replace('.', ',');
      if (!String(draft.minutes).trim() && !draft.startedAt && r.minutes) form.minutes.value = draft.minutes = String(Math.round(r.minutes));
      draft.tags = [...new Set([...draft.tags, ...r.tags])];
      $$('[name=tags]', form).forEach((c) => (c.checked = draft.tags.includes(c.value)));
      save();
      paintWork();
      paintTimer();
      $('[data-work]', root).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      if (!same(r)) toast(`${r.lessons.length ? `${plural(r.lessons.length, 'leçon remplie', 'leçons remplies')}. ` : ''}Vérifie, corrige, puis enregistre.`, { ms: 6500 });
    }).finally(() => (wait.hidden = true));
  });

  const btn = $('[data-timer]', root);
  // La durée saisie peut s'écrire avec une virgule ; illisible, elle compte pour zéro.
  const typed = () => Number(String(draft.minutes).replace(',', '.')) || 0;
  const paintClock = () => {
    $('[data-clock]', root).textContent = clock(draft.startedAt ? Date.now() - draft.startedAt : typed() * 60_000);
  };
  const paintTimer = () => {
    btn.innerHTML = draft.startedAt ? `${icon('stop')}Arrivés` : `${icon('play')}C’est parti`;
    btn.classList.toggle('btn-go', !draft.startedAt);
    btn.parentElement.classList.toggle('rolling', !!draft.startedAt);
    $('[data-hint]', root).textContent = !draft.startedAt ? (draft.minutes ? '' : 'Remets le compteur journalier de la voiture à zéro : tu y liras les kilomètres à l’arrivée.') : navigator.wakeLock ? 'L’écran reste allumé tant que le chrono tourne.' : '';
    paintClock();
    stayAwake();
  };
  // L'écran ne se verrouille pas pendant la sortie. Le navigateur lâche ce verrou dès qu'on change d'application.
  let lock = null;
  let left = false;
  async function stayAwake() {
    const want = () => !left && draft.startedAt && document.visibilityState === 'visible';
    if (want() && (!lock || lock.released)) lock = (await navigator.wakeLock?.request('screen').catch(() => null)) || null;
    if (!want()) lock?.release().catch(() => {});
  }
  document.addEventListener('visibilitychange', stayAwake);
  paintTimer();
  const tick = setInterval(paintClock, 1000);
  const stop = () => {
    if (!draft.startedAt) return true;
    const ok = !forgotten();
    draft.minutes = !ok ? '' : String(Math.max(1, Math.round((Date.now() - draft.startedAt) / 60_000)));
    draft.startedAt = null;
    form.minutes.value = draft.minutes;
    if (!ok) fix('minutes', 'Le chrono était resté en marche. Indique la durée toi-même.');
    return ok;
  };
  const fix = (name, message) => {
    form[name].focus();
    toast(message, { kind: 'error', ms: 7000 });
  };
  btn.addEventListener('click', () => {
    if (draft.startedAt) stop();
    else {
      // Un brouillon préparé la veille part à la date du jour.
      if (!draft.minutes) form.date.value = draft.date = today();
      paintDay();
      draft.startedAt = Date.now() - typed() * 60_000;
    }
    save();
    paintTimer();
  });

  form.addEventListener('input', (e) => {
    const li = e.target.closest('[data-i]');
    if (li) {
      const it = draft.items[li.dataset.i];
      if (e.target.matches('[data-text]')) it.text = e.target.value;
      else it.level = e.target.checked ? e.target.value : null;
    } else {
      Object.assign(draft, { date: form.date.value || today(), minutes: form.minutes.value, km: form.km.value, note: form.note.value, tags: $$('[name=tags]:checked', form).map((c) => c.value) });
      paintDay();
    }
    save();
  });
  work.addEventListener('click', (e) => {
    if (!e.target.closest('[data-rm]')) return;
    const i = Number(e.target.closest('[data-i]').dataset.i);
    draft.items.splice(i, 1);
    save();
    paintWork();
    // La liste est redessinée : la main passe à la leçon voisine, sinon au bouton d'ajout.
    ($$('[data-rm]', work)[Math.min(i, draft.items.length - 1)] || $('[data-add]', root)).focus();
  });
  $('[data-add]', root).addEventListener('click', () => {
    const taken = new Set(draft.items.map((x) => x.lesson));
    const groups = d.lessons
      .filter((x) => x.depth === 0)
      .map((s) => ({ s, list: d.lessons.filter((x) => x.stage === s.id && x.leaf && !taken.has(x.id)) }))
      .filter((g) => g.list.length);
    const box = dialog(
      groups.length
        ? `<h2 class="h2">Ajouter une leçon</h2><input type="search" placeholder="Chercher : rond-point, créneau…" aria-label="Chercher une leçon"><p class="muted" data-none role="status" hidden>Aucune leçon ne correspond.</p>${groups.map(({ s, list }) => `<section data-group><h3 class="h3">${esc(s.title)}</h3><ul class="lessons">${list.map((x) => `<li><a href="#" role="button" data-pick="${esc(x.id)}">${glyph(x.level)}<span class="lt">${esc(x.title)}</span>${icon('plus')}</a></li>`).join('')}</ul></section>`).join('')}`
        : '<h2 class="h2">Ajouter une leçon</h2><p class="muted">Aucune leçon à ajouter.</p>',
      'Ajouter une leçon'
    );
    $('input', box)?.addEventListener('input', (e) => {
      const q = norm(e.target.value.trim());
      let any = false;
      $$('[data-group]', box).forEach((g) => {
        const rows = $$('li', g);
        rows.forEach((r) => (r.hidden = !norm(r.textContent).includes(q)));
        g.hidden = rows.every((r) => r.hidden);
        any ||= !g.hidden;
      });
      $('[data-none]', box).hidden = any;
    });
    box.addEventListener('keydown', (e) => {
      const a = e.key === ' ' && e.target.closest('[data-pick]');
      if (!a) return;
      e.preventDefault();
      a.click();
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
    const timed = stop();
    save();
    paintTimer();
    if (!timed) return;
    // Vérifié ici aussi : sans réseau, un refus du serveur n'arriverait que bien plus tard.
    if (wrong(draft.minutes, 1440)) return fix('minutes', 'La durée s’écrit en minutes, par exemple 45.');
    if (wrong(draft.km, 2000)) return fix('km', 'Les kilomètres s’écrivent en chiffres, par exemple 18 ou 18,5.');
    const body = { id: draft.id, date: draft.date, minutes: draft.minutes, km: draft.km, tags: draft.tags, note: draft.note, remarks: draft.items.filter((x) => x.level || x.text.trim()) };
    busy($('.btn-main', form), async () => {
      try {
        const next = setDetail(await sendDrive(id, body));
        // Après le changement de page, qui ferme les fenêtres ouvertes.
        setTimeout(() => celebrate(d, next) || toast('Sortie enregistrée.'), 450);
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
  return () => {
    left = true;
    clearInterval(tick);
    document.removeEventListener('visibilitychange', stayAwake);
    stayAwake();
  };
}
