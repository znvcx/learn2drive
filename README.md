# Learn2Drive

[![Tests](https://github.com/znvcx/learn2drive/actions/workflows/ci.yml/badge.svg)](https://github.com/znvcx/learn2drive/actions/workflows/ci.yml)

Une application web pour apprendre la conduite pratique à ses enfants, dans la voiture de la famille. Elle dit où en est chacun, ce qu'il faut retravailler et quelle leçon vient ensuite. La théorie est supposée acquise.

*English: a self-hosted web app that helps parents teach their children to drive, step by step, with a ready-made practical programme, a logbook and read-only accounts for the learners. The interface is in French.*

![L'accueil : étape en cours, points à retravailler et suite](docs/accueil.png)

| Le programme | Pendant une sortie | Vue de l'enfant |
| --- | --- | --- |
| ![Programme en onze étapes](docs/programme.png) | ![Une sortie sur téléphone](docs/sortie.png) | ![Le suivi vu par l'enfant](docs/enfant.png) |

## Ce qu'elle fait

- **Un programme prêt à l'emploi** : 11 étapes et 57 leçons, du réglage du siège à l'examen blanc (55 en boîte automatique). Chaque fiche donne l'objectif, quoi montrer et dire, un exercice et l'erreur à surveiller.
- **Un fil conducteur** : à retravailler, en progrès ou acquis. Quand une étape est acquise, la suivante prend sa place.
- **La prochaine sortie, toute prête** : les leçons que tu as choisies, celles à retravailler, puis la suite.
- **Les sorties** : chronomètre, niveaux en un geste, remarques, kilomètres, météo. Tout est gardé sur le téléphone si le réseau manque ou se fige, puis envoyé.
- **Un programme modifiable** : ajouter, corriger, déplacer, supprimer, sur trois niveaux (étape, leçon, sous-leçon).
- **Un compte par personne** : les parents modifient, chaque enfant consulte son suivi et les remarques, sans rien pouvoir changer. Le serveur le vérifie, pas seulement l'écran.
- **Une IA facultative**, avec ta clé (Claude, ChatGPT, Gemini, Mistral, OpenRouter, Groq, DeepSeek, Grok (xAI) ou un serveur compatible OpenAI) : tu racontes la sortie en une phrase et elle remplit le reste, elle prépare la suivante, répond à tes questions, écrit ou complète le programme, détaille une leçon. Elle propose, tu valides. Elle n'est appelée que quand tu le demandes, et la même demande n'est pas payée deux fois.
- **Un rappel des règles** pour accompagner en Suisse et en France, avec sa source officielle. Celui de la Belgique reste général, car les règles dépendent de la région.
- Sur ordinateur et sur téléphone, installable sur l'écran d'accueil, en clair et en sombre.

## Installer

### Sur YunoHost

Le paquet et son mode d'emploi : [learn2drive_ynh](https://github.com/znvcx/learn2drive_ynh).

```bash
sudo yunohost app install https://github.com/znvcx/learn2drive_ynh
```

### À la main

Il faut [Node.js](https://nodejs.org) 22.13 ou plus récent.

```bash
git clone https://github.com/znvcx/learn2drive.git
cd learn2drive
npm ci --omit=dev
npm start
```

L'application est sur http://127.0.0.1:3300. Le premier compte créé devient administrateur.

Pour l'ouvrir sur Internet, place-la derrière un proxy HTTPS, copie `.env.example` en `.env` et règle au moins `SECURE_COOKIES=true` et `SETUP_CODE`. L'installation sur l'écran d'accueil et la lecture sans réseau demandent HTTPS.

### Avec Docker

```bash
cp compose.example.yaml compose.yaml
# Dans compose.yaml, remplace « change-moi » par ton propre code d'installation.
docker compose up -d
```

### Pour essayer

`npm run demo` lance une famille inventée sur http://127.0.0.1:3301 (parent `demo@exemple.org`, enfant `noe1`, mot de passe `papier ciseaux ruban`).

## Premiers pas

1. Crée ton compte, puis ajoute un enfant : pays, boîte de vitesses, programme complet.
2. Dans **Famille et accès**, donne-lui un accès. Il choisit son identifiant et son mot de passe avec le lien.
3. Invite l'autre parent au même endroit.
4. Avant de partir, lis le panneau bleu. En voiture, touche **Démarrer une sortie**.
5. Si tu veux l'aide de l'IA, colle ta clé dans **Réglages**.

## Données

- Tout est dans une base SQLite (`data/learn2drive.db`), sur ton serveur. Aucun traceur, aucune ressource chargée ailleurs.
- Les clés d'IA sont chiffrées avec `APP_SECRET`, ou le fichier `.secret` s'il est absent. Sauvegarde ce secret à part : sans lui, il faut ressaisir les clés.
- L'IA reçoit le programme, les niveaux et les remarques seulement quand un parent la sollicite. Le prénom de l'enfant est remplacé par « l'élève ».
- Le serveur lit aussi la liste publique des tarifs d'OpenRouter pour estimer les dépenses. `PRICES_URL=` (vide) coupe cet appel.
- L'application n'envoie pas d'e-mails. Mot de passe perdu : un parent crée un lien pour son enfant, un administrateur pour un parent. Depuis le serveur : `npm run reset-link -- personne@exemple.org`.

## Participation aux statistiques

À sa première visite, l'administrateur voit un écran qui lui demande si son instance peut être comptée. Sans son accord, rien n'est envoyé. S'il accepte, l'instance envoie une fois par semaine à [ping.zrx.one](https://ping.zrx.one/) : un numéro tiré au hasard, le nom et la version de l'application, le nombre de comptes et le nombre de comptes actifs depuis 30 jours. Aucun nom, aucune adresse, aucun contenu.

Le choix se change à tout moment dans **Administration**, « Participation » ; l'instance est alors retirée des chiffres. `TELEMETRY_URL=` (vide) supprime la question et tout envoi.

## Prudence

Les fiches ne remplacent ni un moniteur ni les règles de ton pays. L'accompagnateur reste responsable, et l'application se remplit à l'arrêt.

## Participer

Voir [CONTRIBUTING.md](CONTRIBUTING.md). Pour une faille, [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE). Police Overpass sous licence OFL.
