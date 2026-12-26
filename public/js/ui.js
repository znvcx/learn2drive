// Petits outils d'interface : échappement, français, icônes, fenêtres, notifications.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const de = (name) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`);
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;
export const day = (d, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => {
  const x = new Date(`${d}T12:00:00`);
  return x.toLocaleDateString('fr-FR', x.getFullYear() === new Date().getFullYear() ? opts : { ...opts, weekday: undefined, year: 'numeric' });
};
export const today = () => new Date().toLocaleDateString('sv-SE');
export const daysTo = (d) => Math.round((new Date(`${d}T12:00:00`) - new Date(`${today()}T12:00:00`)) / 86_400_000);
export const duration = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`);
export const km = (n) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`;
export const agoDate = (s) => new Date(`${String(s).replace(' ', 'T')}Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

// ---------------------------------------------------------------- icônes (traits, 24×24)

const P = {
  home: '<path d="M4 11 12 4l8 7v9h-5.500v-6h-5v6H4z"/>',
  road: '<path d="M8 4 4 20M16 4l4 16M12 4v3m0 3.500v3m0 3.500v3"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.700 2.200c-.8.500-1.200 1-1.200 1.800M12 16.800h.01"/>',
  play: '<path d="M7 4.500v15l12-7.500z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  spark: '<path d="M12 3.500 13.900 10l6.600 2-6.600 2L12 20.500 10.100 14l-6.600-2 6.600-2z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.500M12 7.500h.01"/>',
  phone: '<rect x="6.500" y="2.500" width="11" height="19" rx="2"/><path d="M12 7v7m-3-3 3 3 3-3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  up: '<path d="m6 14 6-6 6 6"/>',
  down: '<path d="m6 10 6 6 6-6"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  gear: '<path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  user: '<circle cx="12" cy="8.500" r="4"/><path d="M4.500 20.500c1.200-3.800 4-5.500 7.500-5.500s6.300 1.700 7.500 5.500"/>',
  users: '<circle cx="9" cy="8.500" r="3.500"/><path d="M2.500 20c1-3.300 3.500-4.800 6.500-4.800s5.500 1.500 6.500 4.800"/><circle cx="17" cy="9.500" r="2.800"/><path d="M17.500 15.500c2.200.3 3.800 1.600 4.500 4.200"/>',
  shield: '<path d="M12 3 4.500 6v5.500c0 4.600 3.200 8.200 7.500 9.500 4.300-1.300 7.500-4.900 7.500-9.500V6z"/>',
  logout: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
  pencil: '<path d="M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19z"/><path d="m14 6.500 3.500 3.500"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"/>',
  external: '<path d="M14 4h6v6m0-6-9 9M18 14v6H4V6h6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  download: '<path d="M12 4v11m-4.500-4.500L12 15l4.500-4.500M5 20h14"/>',
};
export const icon = (name) => `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

/** Logo : la plaque L. */
export const wordmark = (name) => `<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="12" fill="var(--sign)"/><rect x="5" y="5" width="54" height="54" rx="8" fill="none" stroke="#fff" stroke-width="3"/><path d="M22 15h9v27h14v8H22z" fill="#fff"/></svg><span class="brand-name">${esc(name)}</span>`;

// ---------------------------------------------------------------- niveaux : une forme et un nom, jamais la couleur seule

const LEVEL_SVG = {
  todo: '<circle cx="12" cy="12" r="8.500" fill="none" stroke="var(--lv-todo)" stroke-width="2.200"/>',
  rework: '<path d="M12 3 22 20.500H2z" fill="var(--yellow)" stroke="var(--lv-edge)" stroke-width="1.800" stroke-linejoin="round"/><path d="M12 9v5.500M12 17.500h.01" stroke="#1b2026" stroke-width="2.300" stroke-linecap="round"/>',
  progress: '<circle cx="12" cy="12" r="8.500" fill="none" stroke="var(--lv-progress)" stroke-width="2.200"/><path d="M12 3.500a8.500 8.500 0 0 1 0 17z" fill="var(--lv-progress)"/>',
  acquired: '<circle cx="12" cy="12" r="9.600" fill="var(--green)"/><path d="m7.500 12.500 3 3 6-6.500" fill="none" stroke="#fff" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>',
};
export const LEVELS = {};
export const TAGS = {};
const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
export function setRefs({ levels, tags } = {}) {
  for (const [k, label] of Object.entries(levels || {})) {
    if (LEVEL_SVG[k]) LEVELS[k] = { label, svg: LEVEL_SVG[k] };
  }
  for (const k of Object.keys(TAGS)) delete TAGS[k];
  for (const [k, label] of Object.entries(tags || {})) TAGS[k] = cap(label);
}
export const glyph = (level, named = true) => `<svg class="lv" viewBox="0 0 24 24" ${named ? `role="img" aria-label="${LEVELS[level]?.label || ''}"` : 'aria-hidden="true"'}>${LEVELS[level]?.svg || ''}</svg>`;

/** Choix du niveau, en trois gros boutons. */
export const levelPicker = (name, level) =>
  `<div class="levels" role="radiogroup" aria-label="Niveau">${['rework', 'progress', 'acquired']
    .map((k) => `<label><input type="radio" name="${esc(name)}" value="${k}" ${k === level ? 'checked data-on' : ''}><span>${glyph(k, false)}${LEVELS[k].label}</span></label>`)
    .join('')}</div>`;

// Toucher le niveau déjà choisi l'enlève : un bouton radio seul ne permet pas de revenir sur une erreur.
document.addEventListener('click', (e) => {
  if (!e.target.matches?.('.levels input')) return;
  const on = 'on' in e.target.dataset;
  $$('input', e.target.closest('.levels')).forEach((x) => delete x.dataset.on);
  if (!on) return void (e.target.dataset.on = '');
  e.target.checked = false;
  e.target.dispatchEvent(new Event('input', { bubbles: true }));
});

/** Case « afficher le mot de passe », pour tous les mots de passe du formulaire qui la contient. */
export const revealBox = '<label class="check small"><input type="checkbox" data-reveal><span>Afficher le mot de passe</span></label>';
const reveal = (form, on) => $$(on ? '[type=password]' : '[data-secret]', form).forEach((x) => Object.assign(x, { type: on ? 'text' : 'password' }).toggleAttribute('data-secret', on));
document.addEventListener('change', (e) => e.target.matches?.('[data-reveal]') && reveal(e.target.form, e.target.checked));
// À l'envoi, le champ redevient un mot de passe : le navigateur ne le retient pas comme un texte ordinaire.
document.addEventListener('submit', (e) => {
  const box = $('[data-reveal]', e.target);
  if (!box?.checked) return;
  box.checked = false;
  reveal(e.target, false);
}, true);

export const tagPicker = (on = []) =>
  `<fieldset class="field"><legend>Où et par quel temps ?</legend><div class="chips">${Object.entries(TAGS).map(([k, v]) => `<label><input type="checkbox" name="tags" value="${k}" ${on.includes(k) ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div></fieldset>`;

/** Texte d'une fiche : une étape par ligne. */
export const steps = (s) => {
  const lines = String(s).split('\n').map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').trim()).filter(Boolean);
  return lines.length > 1 ? `<ol class="how">${lines.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : `<p>${esc(lines[0] || '')}</p>`;
};

// ---------------------------------------------------------------- notifications et fenêtres

export function toast(message, { kind = 'info', ms = 4500 } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.textContent = message;
  // Une fenêtre ouverte passe au-dessus de la page : la notification la rejoint pour rester visible.
  (document.querySelector('dialog[open]:last-of-type') || document.body).append(box);
  box.replaceChildren(el);
  setTimeout(() => el.remove(), ms);
}
export const toastError = (err) => toast(err?.message || String(err), { kind: 'error', ms: 7000 });

/** Lance une action liée à un bouton : bouton bloqué pendant l'attente, erreur affichée. Renvoie undefined si elle échoue. */
export async function busy(btn, fn) {
  if (btn?.getAttribute('aria-disabled') === 'true') return undefined;
  btn?.setAttribute('aria-disabled', 'true');
  btn?.classList.add('is-busy');
  try {
    return await fn();
  } catch (err) {
    toastError(err);
    return undefined;
  } finally {
    btn?.removeAttribute('aria-disabled');
    btn?.classList.remove('is-busy');
  }
}

/** Fenêtre (élément <dialog>) : fermée par Échap, le fond ou [data-close]. keep : un clic à côté ne ferme pas (saisie longue). */
export function dialog(html, label, { keep = false } = {}) {
  const d = document.createElement('dialog');
  d.className = 'dialog';
  d.setAttribute('aria-label', label);
  d.innerHTML = `<button type="button" class="icon-btn dialog-x" data-close aria-label="Fermer">${icon('x')}</button>${html}`;
  d.addEventListener('click', (e) => ((e.target === d && !keep) || e.target.closest('[data-close]')) && d.close());
  d.addEventListener('close', () => {
    document.body.append(document.getElementById('toasts'));
    d.remove();
  });
  document.body.append(d);
  // Sans cela, le navigateur vise la croix, ou ouvre le clavier du téléphone.
  d.autofocus = true;
  d.showModal();
  return d;
}

export function confirmBox(question, yes) {
  return new Promise((resolve) => {
    let answer = false;
    const d = dialog(`<p class="ask">${esc(question)}</p><div class="row"><button type="button" class="btn btn-danger" data-yes>${esc(yes)}</button><button type="button" class="btn" data-close>Annuler</button></div>`, 'Confirmation');
    $('[data-yes]', d).addEventListener('click', () => {
      answer = true;
      d.close();
    });
    d.addEventListener('close', () => resolve(answer));
  });
}

/** Montre un lien à transmettre, avec copie et partage. */
export function shareLink(path, title, note) {
  const url = `${location.origin}${location.pathname}${path}`;
  const d = dialog(
    `<h2 class="h2">${esc(title)}</h2><p>${esc(note)}</p><input class="link-out" readonly value="${esc(url)}" aria-label="Lien">
     <div class="row"><button type="button" class="btn btn-main" data-copy>${icon('copy')}Copier le lien</button>${navigator.share ? '<button type="button" class="btn" data-share>Envoyer…</button>' : ''}</div>`,
    title
  );
  $('[data-copy]', d).addEventListener('click', async () => {
    $('.link-out', d).select();
    const ok = await navigator.clipboard?.writeText(url).then(() => true, () => false);
    toast(ok ? 'Lien copié.' : 'Copie le lien sélectionné.');
  });
  $('[data-share]', d)?.addEventListener('click', () => navigator.share({ url, title }).catch(() => {}));
}
