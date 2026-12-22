# Participer

Les idées et les corrections sont bienvenues, surtout sur le contenu des leçons (`src/data/program.js`) et les règles des pays (`src/data/countries.js`, toujours avec une source officielle).

```bash
npm ci
git config core.hooksPath .githooks
npm run dev     # http://127.0.0.1:3300, redémarre à chaque modification
npm run demo    # une famille inventée, sur le port 3301
npm test
```

- Pas d'étape de compilation : ce qui est dans `public/` est servi tel quel.
- Chaque commit `feat` ou `fix` ajoute une phrase aux nouveautés : `node scripts/changelog.mjs "Ce que la personne verra"`.
- L'organisation du code et les règles à respecter sont dans [AGENTS.md](AGENTS.md).
