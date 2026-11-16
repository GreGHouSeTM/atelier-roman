# Architecture — Atelier Roman

Ce document décrit comment l'application est construite et déployée sur le PC de l'auteur.
Les règles de code, le design system, le vocabulaire et le contrat des URL sont dans [ENGINEERING.md](ENGINEERING.md) : ils ne sont pas répétés ici.

## Vue d'ensemble

```text
Navigateur (http://127.0.0.1:3000)                Serveur Next.js local (Node 22)
┌───────────────────────────────────┐            ┌──────────────────────────────────────┐
│ Écrans React (App Router)         │  fetch     │ src/app/api/ai/*      → Gemini / Groq │
│ useProject() → IndexedDB          │ ─────────► │ src/app/api/backup    → disque        │
│ backup-client (copie différée)    │            │ src/app/api/settings  → .env.local    │
│                                   │            │ src/app/api/update/*  → GitHub        │
└───────────────────────────────────┘            └──────────────────────────────────────┘
```

- **Next.js 16 (App Router), React 19, TypeScript strict.** Le serveur n'écoute que sur `127.0.0.1` ; toutes les routes qui touchent au disque, aux clés ou aux mises à jour refusent les requêtes non locales (`assertLocalRequest`, `src/lib/updater.ts`).
- **Données** : les romans vivent dans IndexedDB (`src/lib/storage.ts`, base `atelier-roman`, magasins `projects` et `conversations`). Aucun champ de `BookProject` n'est retiré ni renommé : les données anciennes restent lisibles (`normalizeProject`).
- **IA** : uniquement côté serveur, par `src/lib/ai/provider.ts` (streaming, relance, bascule Gemini ↔ Groq, JSON validé, mode `mock`). Les clés sont lues dans `process.env` à chaque appel.

## Écrans

| Zone | Code |
| --- | --- |
| Bibliothèque `/` | `src/app/(main)/page.tsx`, `src/components/library/*` |
| Importer `/import` | `src/app/(main)/import/*`, `src/lib/import-project.ts` |
| Réglages `/settings` | `src/app/(main)/settings/page.tsx`, `src/components/settings/*` |
| Un roman `/projects/[id]/…` | `src/app/projects/[id]/*` (chargé une fois par `ProjectProvider`) |
| Manuscrit | `src/components/studio/*` |
| Livre (export) | `src/components/publish/*`, `src/lib/export/*` (EPUB 3, Word, impression, Markdown, texte, couvertures) |

## Sauvegarde sur disque

1. Chaque enregistrement (`saveProject`) écrit dans IndexedDB puis programme une copie (`src/lib/backup-client.ts`, délai 12 s, regroupement, envoi à la fermeture de l'onglet).
2. `POST /api/backup` écrit de façon atomique `<dossier>/<id>/latest.json` et `<dossier>/<id>/AAAA-MM-JJ.json` (30 jours gardés).
   Avec `{ keep: true }`, il écrit seulement une copie horodatée `AAAA-MM-JJTHH-MM-SS.json` (20 gardées) : c'est la version mise à l'abri avant qu'une restauration ou un import ne la remplace.
3. `GET /api/backup` liste les romans et leurs versions ; `GET /api/backup?id=…&file=…` renvoie une version.
4. Dossier : `ATELIER_BACKUP_DIR`, sinon `Documents/Atelier Roman/Sauvegardes`, hors du dossier de l'application.

Règles côté interface : on ne restaure jamais par-dessus un roman existant sans confirmation ; « copie » est le choix par défaut ; un roman supprimé ou ignoré est mémorisé (`localStorage`, clé `atelier-roman-backups-set-aside`) pour que la Bibliothèque ne le repropose pas, tant qu'aucune copie plus récente n'apparaît.

## Réglages d'IA

`GET/POST /api/settings/ai` (`src/app/api/settings/ai/`) :

- GET renvoie l'état (`configured`, `masked` = « ••••a1b2 », modèle, fournisseur, mode démonstration) et **jamais** une clé.
- POST n'accepte que `GEMINI_API_KEY`, `GROQ_API_KEY`, `GEMINI_MODEL`, `GROQ_MODEL`, `AI_PROVIDER`, refuse les valeurs qui demanderaient des guillemets, réécrit `.env.local` en gardant les autres lignes, les commentaires et les fins de ligne (le fichier est créé depuis `.env.example` s'il manque), par fichier temporaire + renommage. Il met aussi `process.env` à jour : le changement s'applique sans redémarrer.
- En mode démonstration (`AI_PROVIDER=mock` au lancement), le fournisseur choisi est écrit dans le fichier mais le mode démonstration reste actif jusqu'au prochain lancement.
- `ATELIER_ENV_FILE` remplace le chemin du fichier (tests).
- `POST /api/ai/status` envoie un très court message à chaque fournisseur (`testAIProviders`).

## Mises à jour (Windows)

- Le jeton GitHub est chiffré par DPAPI (PowerShell `ConvertFrom-SecureString`) dans `%APPDATA%\AtelierRoman\update-config.json`, jamais renvoyé à l'interface.
- `GET /api/update/check` compare la version de `package.json` sur `main` à la version locale.
- `POST /api/update/install` télécharge l'archive du commit, la vérifie (taille, chemins, nombre de fichiers ; `.git`, `node_modules`, `.next` et `.env.local` ignorés), puis lance un script PowerShell détaché qui : arrête le serveur du port 3000, fait une copie de retour, remplace les fichiers (en gardant `.env.local`, `node_modules`, `.git`, et en supprimant `.next`), remet les scripts `.bat`/`.vbs` en fins de ligne CRLF, lance `npm install` si les dépendances ont changé, redémarre `START-WINDOWS.bat` sans surveillance (`ATELIER_UNATTENDED=1`) et attend jusqu'à 10 minutes une réponse HTTP. En cas d'échec, l'ancienne version est remise en place. Journaux : `%APPDATA%\AtelierRoman\Logs\`.
- L'interface (`src/lib/client-updater.ts`) n'annonce la fin qu'une fois que le serveur redémarré confirme la version **et** le commit attendus (attente maximale : 15 minutes).

## Lanceur Windows

`START-ATELIER.vbs` lance `START-WINDOWS.bat` dans une fenêtre réduite. Le script :

1. vérifie Node.js 22+ ; si l'application répond déjà sur le port 3000, ouvre simplement le navigateur ;
2. lance `npm install` si `next` ou `react` manquent, ou si les dépendances de `package.json` ont changé (empreinte dans `node_modules\.atelier-deps.txt`) ;
3. crée `.env.local` depuis `.env.example` s'il manque ;
4. compare la version de l'application (`version` de `package.json` + commit git s'il existe) à `.next\atelier-build.txt` ; si elle diffère ou si le build manque, exécute `next build` et écrit le repère ;
5. lance `next start --hostname 127.0.0.1 --port 3000` et ouvre le navigateur dès que le serveur répond ; si le build a échoué, démarre `next dev` à la place.

Les scripts sont en ASCII, en CRLF (`.gitattributes`), sans bloc entre parenthèses (uniquement des `goto`) et avec PowerShell seulement dans `STOP-ATELIER.vbs`.

**Non vérifié sur Windows réel** (la conception a été relue, pas exécutée) : le lanceur, le mode réduit du `.vbs`, l'ouverture du navigateur par `explorer.exe`, et les fins de ligne de l'archive « zipball » de GitHub (le script de mise à jour les corrige de toute façon).

## Tests

- `tests/e2e/*.spec.ts` (Playwright) avec l'IA simulée ; `tests/e2e/helpers.ts` pour semer et relire IndexedDB.
- `library.spec.ts` couvre la Bibliothèque, l'import, les Réglages, la mise à jour (réseau simulé par `page.route`) et la largeur de 390 px. Le test des clés d'IA ne s'exécute que si `ATELIER_ENV_FILE` est défini.
- CI : typecheck, build, puis tests sur `next start` (`E2E_PROD=1`).
