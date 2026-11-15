# Atelier Roman

**De l'idée au livre terminé.** Atelier Roman est un studio local-first de création littéraire assistée par IA. Il démarre comme une application web exécutée sur le PC de l'auteur, avec une interface en français, anglais et russe. L'architecture est préparée pour une future synchronisation cloud, qui n'est pas encore activée.

## Direction d'expérience — version 0.2.8

Atelier Roman suit désormais une règle d'interface progressive : les tâches quotidiennes restent visibles, les options avancées sont accessibles sans encombrer les écrans, et chaque information narrative a une place de référence unique. Le synopsis est le résumé complet de l'histoire ; le pitch est une présentation courte ; l'idée d'origine reste une note libre facultative.

La navigation d'un projet distingue cinq espaces principaux (Vue d'ensemble, Écriture, Plan, Personnages, Univers) et les outils complémentaires (Brief, Génération, Révision, Analyse, Publication). Les menus secondaires restent fermés tant que l'auteur ne les ouvre pas.

Les principes de conception sont documentés dans `docs/PRODUCT-EXPERIENCE.md`.

## Version 0.2.8 — expérience unifiée

- Navigation de projet recentrée sur les espaces de travail fréquents ; les outils secondaires restent accessibles dans un menu fermé par défaut.
- Brief du roman progressif : synopsis au premier plan, idée d'origine et pitch facultatifs, paramètres avancés repliés.
- Un seul point d'édition pour le synopsis ; état d'analyse éditoriale explicite quand aucun point n'est détecté.
- Hiérarchie visuelle harmonisée sur bibliothèque, création, atelier, studio, plan, génération, fiches, révision, analyse et publication.
- Contrôles clavier et affichage mobile renforcés ; tests E2E ajoutés pour la navigation et le brief.
- Principes et critères d'acceptation : `docs/PRODUCT-EXPERIENCE.md`.

## Ce qui est déjà implémenté

### Création
- Bibliothèque de projets et sauvegarde/restauration JSON.
- **Mode Simple** pour démarrer avec les paramètres essentiels.
- **Mode Avancé** pour accéder à tous les paramètres littéraires.
- Proposition IA individuelle pour chaque champ affiché.
- Action globale pour compléter les champs vides sans écraser les choix de l'auteur.
- La langue de l'interface est indépendante de la langue du roman.

### Construction du roman
- Génération IA d'un plan de chapitres par lots, avec sauvegarde de chaque lot.
- Fiches de personnages et de lieux.
- Proposition IA pour chaque champ de personnage et de lieu, plus complétion globale des fiches.
- Ajout, modification, suppression et déplacement des chapitres et scènes.
- Proposition IA champ par champ pour les titres, résumés, objectifs et points de bascule des chapitres/scènes.
- Projet organisé en chapitres et scènes plutôt qu'en un seul bloc de texte.

### Rédaction
- Studio d'écriture avec sélection du manuscrit libre ou d'une scène.
- Vue livre avec rendu typographique sur papier.
- Sauvegarde automatique locale du Studio.
- Continuation IA depuis le document sélectionné.
- Réécriture IA d’un passage sélectionné, avec comparaison original/proposition et remplacement strictement limité à la sélection.
- Génération scène par scène, sur un chapitre ou sur tout le plan.
- Sauvegarde après chaque scène générée ; les scènes déjà rédigées sont ignorées lors de la reprise.

### Analyse et publication
- Tableau de bord structurel et analyse IA du plan.
- Espace de corrections éditoriales : préparation des propositions sur plusieurs observations, sélection des changements, détection des conflits de cible et application groupée.
- Historique réversible des corrections éditoriales, avec protection des champs retouchés manuellement après application.
- Import d'un roman rédigé dans un outil d'IA externe depuis un fichier JSON structuré Atelier Roman, ou import d'un manuscrit libre TXT/Markdown.
- Gestionnaire de mises à jour Windows intégré à la bibliothèque : vérification GitHub et installation en un clic après configuration initiale.
- Export EPUB 3 généré localement.
- Préparation d'un PDF paginé via la fenêtre d'impression du navigateur (choisir « Enregistrer au format PDF »).
- Export TXT et Markdown.
- Conversion MOBI déclenchable depuis l'application si Calibre est installé sur le PC.

## Importer un roman rédigé avec une IA externe

Atelier Roman ne nécessite pas d'API Gemini ou Groq pour importer un contenu déjà rédigé par ChatGPT ou un autre outil.

- Dans la bibliothèque, choisir **Importer un contenu IA**.
- Télécharger le modèle JSON fourni par l'application.
- Demander à l'IA de le remplir en conservant strictement le format `atelier-roman-import`, version `1`.
- Importer le fichier JSON, vérifier l'aperçu, puis créer le projet.

Le format structuré peut renseigner les champs du projet, les personnages, les lieux, les fils narratifs, la chronologie, les chapitres, les scènes et le texte intégral des scènes. Les identifiants sont recréés à l'import et les références de chronologie sont remappées.

Un fichier TXT ou Markdown classique est aussi accepté : son contenu est placé dans le manuscrit libre. Un texte brut ne peut pas remplir de façon fiable les fiches et les chapitres sans structure explicite. L'import crée toujours un nouveau projet et n'écrase pas les romans existants. Taille maximale actuelle : 25 Mo.

## Mises à jour intégrées (Windows)

Le gestionnaire est accessible depuis la bibliothèque. Comme le dépôt GitHub est privé, il faut configurer une seule fois un jeton d'accès personnel GitHub à granularité fine :

1. Ouvrir le lien de création proposé dans l'application.
2. Limiter l'accès au dépôt `GreGHouSeTM/atelier-roman`.
3. Accorder uniquement **Contents: Read-only** (la lecture des métadonnées du dépôt est gérée par GitHub).
4. Coller le jeton dans l'application et enregistrer.

Le jeton est chiffré avec Windows DPAPI, lié au compte Windows courant, et conservé dans `%APPDATA%\\AtelierRoman\\update-config.json`, en dehors du dossier du programme et de `.env.local`. Il n'est pas renvoyé à l'interface.

Ensuite, **Vérifier les mises à jour** puis **Installer** suffisent. Le programme ferme son serveur local, prépare et vérifie l'archive, conserve `.env.local`, `node_modules` et les données IndexedDB du navigateur, remplace les fichiers, réinstalle les dépendances si elles ont changé et redémarre l'application. Une copie temporaire des anciens fichiers est conservée le temps de l'installation afin de pouvoir revenir à la version précédente en cas d'échec.

**Première installation de cette fonction :** une version antérieure d'Atelier Roman ne peut pas se mettre à jour elle-même. Il faut installer manuellement une dernière fois la version qui contient ce gestionnaire. Les mises à jour suivantes pourront être faites depuis la bibliothèque. Cette fonction est actuellement réservée à Windows.

## Ce qui reste à développer

Cette version est un premier incrément fonctionnel, pas encore la version finale du produit. Les briques suivantes restent à construire ou à approfondir : éditeur riche Tiptap (la sélection/réécriture actuelle est opérationnelle dans le textarea, Tiptap permettra les annotations et la mise en forme), mémoire narrative persistante avancée, suivi des fils d'intrigue et de la chronologie, gestion complète des tomes/sagas, file de génération exécutée côté serveur après fermeture de l'onglet, historique/branches de versions, contrôle approfondi de cohérence, couverture, export DOCX, validation EPUBCheck et synchronisation cloud.

Le MOBI est un format ancien ; l'EPUB est le format numérique principal. La conversion MOBI requiert Calibre installé localement. Le PDF utilise pour l'instant l'impression du navigateur et non un moteur PDF serveur.

## Prérequis Windows

- Windows 10 ou 11.
- Node.js 22 ou plus récent (Node 22 LTS recommandé).
- npm fourni avec Node.
- Une clé API Gemini (recommandée) et éventuellement Groq pour le secours IA.
- Calibre uniquement si l'export MOBI est nécessaire.

## Démarrer l'application

1. Extraire le dossier `atelier-roman` à l'endroit souhaité.
2. Ouvrir le dossier dans PowerShell ou Windows Terminal.
3. Installer les dépendances :

   ```powershell
   npm install
   ```

4. Copier `.env.example` vers `.env.local` si ce fichier n'existe pas déjà.
5. Ouvrir `.env.local` et configurer les fournisseurs. Configuration recommandée (Gemini prioritaire, Groq en secours) :

   ```env
   AI_PROVIDER=auto
   GEMINI_API_KEY=COLLER_LA_CLE_GEMINI_ICI
   GEMINI_MODEL=gemini-3.8-flash
   GROQ_API_KEY=COLLER_LA_CLE_GROQ_ICI
   GROQ_MODEL=openai/gpt-oss-120b
   ```

   Ou laisser `AI_PROVIDER=auto`, renseigner les clés des deux fournisseurs et laisser Atelier Roman utiliser Gemini en priorité, puis Groq en secours si Gemini refuse la clé, le modèle ou la requête, ou si le service est temporairement indisponible. Pour forcer Gemini, utiliser `AI_PROVIDER=gemini`.

   **Important :** les clés Gemini doivent provenir de [Google AI Studio](https://aistudio.google.com/apikey). Après chaque modification de `.env.local`, arrête complètement le serveur Atelier Roman (`STOP-ATELIER.vbs` ou `Ctrl+C`), puis relance-le. Le panneau `API IA` de l’application envoie un vrai court appel de test et affiche le motif technique si un fournisseur le refuse.

6. Démarrer :

   ```powershell
   npm run dev
   ```

7. Ouvrir <http://127.0.0.1:3000>.

Tu peux aussi lancer `START-WINDOWS.bat`, qui installe les dépendances si nécessaire et démarre l'application.

### Ouvrir l'application sans fenêtre de commande

- Double-clique sur `START-ATELIER.vbs` : le serveur démarre discrètement et le navigateur s'ouvre automatiquement.
- Pour arrêter le serveur, double-clique sur `STOP-ATELIER.vbs`.
- Tu peux créer un raccourci vers `START-ATELIER.vbs` sur le Bureau Windows.

Ce lanceur évite la fenêtre noire, mais Atelier Roman reste une application locale ouverte dans ton navigateur. Ce n'est pas encore un exécutable Windows autonome (.exe) ; un paquet Desktop Electron/Tauri serait une étape distincte.

Le gestionnaire de mises à jour intégré est disponible dans la bibliothèque à partir de la version 0.2.0. Il ne remplace pas `.env.local` et ne touche pas à IndexedDB.

## Configuration MOBI facultative

Installe Calibre depuis <https://calibre-ebook.com/download>. Si `ebook-convert.exe` n'est pas disponible dans le `PATH`, ajoute son chemin complet dans `.env.local` :

```env
CALIBRE_EBOOK_CONVERT="C:\\Program Files\\Calibre2\\ebook-convert.exe"
```

## Clés API et confidentialité

Les clés Gemini et Groq sont lues uniquement côté serveur. Ne jamais les placer dans une variable `NEXT_PUBLIC_*`, dans un fichier du dépôt ou dans GitHub. Le fichier `.env.local` est ignoré par Git.

Les projets sont stockés dans IndexedDB du navigateur utilisé sur ce PC. Ils ne sont pas envoyés à GitHub. **La suppression des données du navigateur peut supprimer les projets : exporte régulièrement la sauvegarde JSON depuis la bibliothèque.** Lors d'une demande IA, le contexte nécessaire est transmis au fournisseur réellement utilisé (Gemini ou Groq). Le mode automatique peut transmettre la même demande au second fournisseur si le premier renvoie une erreur temporaire ou une limite de requêtes. Vérifie les conditions de conservation et de traitement du fournisseur choisi avant d'envoyer un manuscrit confidentiel.

Le dépôt doit rester privé. Les manuscrits, exports et sauvegardes sont exclus de Git.

## Scripts

```powershell
npm run dev       # serveur local de développement
npm run build     # compilation de production
npm run start     # serveur local de production
npm run typecheck # vérification TypeScript
```

## Architecture en bref

```text
src/
  app/                 Pages Next.js et routes API
  components/          Navigation, onglets et composants partagés
  lib/                 Types, traductions, stockage et adaptateur IA
  app/api/ai/          Routes de génération et d'analyse
  app/api/export/      Conversion MOBI via Calibre
```

La persistance et le fournisseur IA sont isolés dans `src/lib/storage.ts` et `src/lib/gemini.ts`. Le module IA peut utiliser Gemini ou Groq sans changer les prompts des fonctions de génération.
