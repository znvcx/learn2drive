# Learn2Drive : guide pour les agents et les contributeurs

Application web familiale pour transmettre la conduite **pratique**. La théorie est hors sujet. Priorité absolue : rester simple à utiliser, par un parent assis côté passager, sur un téléphone.

## Commandes
- `npm run dev` (port 3300), `npm run demo` (port 3301, base jetable), `npm test`.
- Lancer `npm test` avant de commiter. Regarder toute modification visible à 390 px et à 1280 px, en clair et en sombre, côté parent et côté enfant.

## Organisation
- `src/server.js` : Express 5, en-têtes de sécurité, montage des routes. `src/config.js` : variables d'environnement.
- `src/db/schema.sql` : `node:sqlite`. Une colonne ajoutée après coup se déclare aussi dans `ADDED` (`src/db/index.js`), pour les bases existantes.
- `src/data/program.js` : programme intégré. `src/data/countries.js` : règles par pays, avec source et date de vérification (`CHECKED`).
- `src/services/learners.js` : suivi, arbre des leçons, étape en cours. `ai.js` : les demandes à l'IA. `engines.js` : clés et quotas. `families.js` : membres et invitations.
- `src/llm/` : les fournisseurs. `@anthropic-ai/sdk` pour Claude, `fetch` pour les autres.
- `public/js/views/` : une vue par page, qui exporte `render(root, ...args)` et peut renvoyer une fonction de nettoyage. `learner.js` : morceaux communs au suivi. `scene.js` : la vue à travers le pare-brise (accueil, connexion, chrono, étape franchie). `outbox.js` : sorties en attente de réseau. `store.js` : tout ce que l'appareil garde.

## Règles à ne pas casser
- **L'enfant ne modifie que ses propres commentaires (et son ressenti).** Le niveau officiel, le programme et les sorties restent réservés aux parents. Le contrôle est sur le serveur ; toute nouvelle route d'écriture s'ajoute à la liste du test « lecture seule ».
- **Une famille ne voit jamais une autre.** Toujours passer par `learnerFor` / `lessonFor`, jamais par un identifiant brut.
- **Trois niveaux au plus** : étape, leçon, sous-leçon. Le niveau d'une leçon est celui de sa dernière remarque qui en porte un ; il n'est pas stocké.
- **L'IA propose, le parent valide.** Rien n'entre au programme sans clic. Le prénom de l'enfant ne part jamais chez un fournisseur (`masker`).
- **Aucun jeton gaspillé** : l'IA n'est appelée que sur un geste du parent, une demande par appel, sans historique renvoyé. Toute nouvelle demande passe par `ask`, qui reprend la réponse déjà payée si rien n'a changé ; `keep()` seulement une fois la réponse jugée utilisable.
- **Le réseau peut se figer** : une lecture gardée sur l'appareil et l'envoi d'une sortie ont un délai (`api.js`, `outbox.js`, `sw.js`). Pas de délai sur ce qui ne se renvoie pas sans doublon.
- **Une sortie est renvoyée sans doublon** : son identifiant est choisi sur l'appareil.
- Toute écriture exige l'en-tête `x-learn2drive`. Pas de script dans le HTML (CSP). Toute valeur affichée passe par `esc()`.
- Adresses relatives partout : l'application vit aussi dans un sous-dossier. Un nouveau fichier de `public/js` s'ajoute à la liste de `public/sw.js`.
- Aucune ressource externe, aucun traceur. Seul envoi admis : les totaux de `src/services/telemetry.js`, après un oui de l'administrateur. Ne rien y ajouter sans reposer la question.

## Écriture et design
- Français, tutoiement, phrases courtes, pas d'emoji ni de tiret cadratin. Dire « l'élève » dans les fiches, sans supposer « il » ou « elle ».
- Le design vient de la signalisation : un seul panneau bleu par page (sauf le choix de l'enfant), suspendu au-dessus de la route sur l'accueil. L'arrivée en voiture est la seule animation qui part toute seule, une fois, jamais si les animations sont réduites. La route pour l'avancement, le jaune réservé à « Démarrer une sortie » et à ce qui est à retravailler. Un niveau a toujours une forme et un nom, jamais la couleur seule.

## Nouveautés et versions
- Chaque commit `feat` ou `fix` (et toute modification visible, même petite) contient une entrée de `public/changelog.json` : `node scripts/changelog.mjs "Résumé simple"`, puis `git add public/changelog.json`. Écrire en français, au tutoiement, une phrase simple pour les utilisateurs, sans jargon, sans nom de fichier/fonction ni détail de faille, sans tiret cadratin. Un changement invisible peut être résumé par « Un peu de ménage en coulisses. ».
- `.githooks/commit-msg` le vérifie (`git config core.hooksPath .githooks`), et `scripts/auto-improve/config.json` active `"changelog": true` pour que les commits automatiques fassent de même.
- À chaque nouveau déploiement sur le serveur (et avant un push), vérifier commit par commit (`git log origin/main..HEAD` et depuis le dernier tag publié) que chaque nouveauté est bien présente dans `public/changelog.json`, en complétant les entrées manquantes si besoin.
- Publier : `node scripts/changelog.mjs --release X.Y.Z` (si rien n'est en attente, `--release` crée une entrée discrète pour suivre le numéro de `package.json`), `npm version X.Y.Z --no-git-tag-version`, commit `chore: release vX.Y.Z`, étiquette `vX.Y.Z`, version GitHub. Ensuite, dans `learn2drive_ynh` : adresse, `sha256` et `version = "X.Y.Z~ynh1"` du `manifest.toml`.
