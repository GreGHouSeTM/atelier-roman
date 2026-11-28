# Atelier Roman

**De l'idée au livre terminé.** Atelier Roman est un atelier d'écriture de romans qui fonctionne sur votre ordinateur, dans votre navigateur. Il vous accompagne en cinq étapes, avec une IA (Gemini, Groq, Mistral, OpenRouter ou NVIDIA NIM) qui joue le rôle de partenaire éditorial : elle connaît tout votre roman, propose, et **ne modifie jamais votre texte sans votre accord**.

- Vos romans restent sur votre ordinateur. Ils sont enregistrés automatiquement, et copiés chaque jour dans un dossier de sauvegarde.
- Interface en français, anglais et russe. La langue de chaque livre est indépendante de celle de l'interface.
- Sans clé d'IA, tout fonctionne sauf l'assistant et les outils d'IA.

## Installer sous Windows 10 ou 11

1. **Installez Node.js 22 LTS** depuis <https://nodejs.org/> (bouton « LTS », options par défaut).
2. **Récupérez Atelier Roman** : téléchargez l'archive ZIP du dépôt et extrayez-la, par exemple dans `Documents\Atelier Roman\Application`. Évitez un dossier synchronisé en permanence (OneDrive) pour le dossier de l'application.
3. **Double-cliquez sur `START-ATELIER.vbs`.** La première fois, Atelier Roman installe ses composants puis prépare l'application : comptez quelques minutes. Une fenêtre réduite apparaît dans la barre des tâches ; le navigateur s'ouvre tout seul sur <http://127.0.0.1:3000> quand tout est prêt.
4. Pour les fois suivantes, le démarrage prend quelques secondes. Vous pouvez créer un raccourci vers `START-ATELIER.vbs` sur le Bureau.
5. **Pour quitter**, double-cliquez sur `STOP-ATELIER.vbs` (ou fermez la fenêtre d'Atelier Roman). Rien n'est perdu : tout est déjà enregistré.

`START-WINDOWS.bat` fait la même chose dans une fenêtre visible : utile pour lire un message d'erreur.

## Utiliser Atelier Roman sans rien installer (version web)

Sur un ordinateur où vous ne pouvez rien installer (ordinateur professionnel sans droits administrateur), ouvrez simplement :

**<https://greghousetm.github.io/atelier-roman/>**

C'est la même application, entièrement dans le navigateur : aucun programme, aucun serveur. Différences avec la version Windows :

- **Vos romans et vos clés restent dans le navigateur de cet ordinateur.** Rien n'est envoyé ailleurs, sauf le texte transmis au fournisseur IA choisi quand vous faites appel à l'IA. Il n'y a pas de synchronisation entre ordinateurs : pour passer un roman d'un ordinateur à l'autre, utilisez **Réglages › Sauvegardes › Tout exporter**, puis **Restaurer depuis un fichier** sur l'autre ordinateur.
- **Sauvegardes** : avec Chrome ou Edge, choisissez une fois un dossier dans **Réglages › Sauvegardes** (par exemple dans Documents) ; chaque roman y est copié automatiquement, avec une version par jour. Après un redémarrage du navigateur, un clic sur « Autoriser » suffit pour reprendre les copies. Avec un autre navigateur, exportez régulièrement vos romans.
- **Pas de mise à jour à faire** : la page en ligne est toujours la dernière version.
- Le pare-feu de certaines entreprises peut bloquer un fournisseur IA : dans ce cas l'assistant ne peut pas répondre ; « Tester la connexion » le montre tout de suite.
- Sur un ordinateur partagé, supprimez vos clés dans les Réglages en partant.

**Mise en ligne (une seule fois, par le propriétaire du dépôt)** : sur GitHub, **Settings › General › Danger Zone › Change visibility → Public** (GitHub Pages est gratuit pour un dépôt public ; le dépôt ne contient aucun roman ni aucune clé), puis **Settings › Pages › Build and deployment › Source : GitHub Actions**. Ensuite, chaque modification fusionnée sur `main` met la version web à jour automatiquement en quelques minutes (workflow `.github/workflows/pages.yml`).

## Activer l'assistant (clé d'IA gratuite)

Dans l'application : **Réglages › Intelligence artificielle**. Il n'y a aucun fichier à modifier.

- **Gemini** (recommandé) : créez une clé sur [Google AI Studio](https://aistudio.google.com/apikey), puis collez-la dans le champ « Clé Gemini ».
- **Groq** (secours, très rapide) : créez une clé sur la [console Groq](https://console.groq.com/keys).
- **Mistral** : [créez une clé API Mistral](https://console.mistral.ai/api-keys/).
- **OpenRouter** : [créez une clé OpenRouter](https://openrouter.ai/keys). Dans les réglages avancés, indiquez l'identifiant exact du modèle affiché dans son catalogue.
- **NVIDIA NIM** : [créez une clé NVIDIA](https://build.nvidia.com/). Dans les réglages avancés, indiquez l'identifiant exact du modèle disponible dans le catalogue NIM.

- Une seule clé suffit. En mode automatique, Atelier Roman essaie les fournisseurs configurés dans cet ordre : Gemini, Groq, Mistral, OpenRouter, NVIDIA NIM. Vous pouvez imposer un fournisseur dans les Réglages.
- **Tester la connexion** vérifie chaque clé et affiche le temps de réponse.

Les clés restent sur votre ordinateur (dans le fichier `.env.local` du dossier de l'application) et ne sont jamais réaffichées en entier. Le texte du roman n'est envoyé au fournisseur que lorsque vous faites appel à l'IA ; consultez ses conditions avant d'y soumettre un manuscrit confidentiel.

## Le parcours en cinq étapes

1. **Préparer** — le *brief* (idée, pitch, synopsis, intentions), les *personnages* et l'*univers*. L'IA peut proposer chaque champ ; elle ne remplace jamais ce que vous avez écrit sans que vous le demandiez.
2. **Construire** — le *plan* en chapitres et scènes, que l'IA peut générer à partir du brief. Elle peut aussi rédiger un premier jet des scènes, une par une.
3. **Écrire** — le *manuscrit*, avec l'assistant à droite : il propose des modifications, que vous acceptez ou refusez. Chaque remplacement est gardé dans l'historique de la scène et peut être annulé.
4. **Réviser** — diagnostic d'un chapitre, analyse du roman entier, cohérence (dates, personnages, fils d'intrigue).
5. **Publier** — le *livre* : métadonnées, couverture, aperçu, puis export EPUB 3 (et Word, PDF par impression, Markdown, texte).

La *mémoire du roman* (un résumé de chaque scène écrite, tenu à jour en arrière-plan) permet à l'assistant de se souvenir de toute l'histoire. Elle peut être désactivée dans les Réglages.

## Importer un texte existant

**Importer** (barre latérale) accepte :

- **Word (.docx)**, **texte (.txt)** et **Markdown (.md)**. Les chapitres sont reconnus automatiquement (« Chapitre 12 », « CHAPITRE XII », « Chapter 3 », « Глава 4 », titres Markdown `#`, styles de titre de Word, numéros seuls sur leur ligne) et les séparateurs `***`, `* * *` ou `---` découpent les scènes. L'italique de Word devient `*…*`. Sans titre de chapitre, vous choisissez entre un chapitre unique et le brouillon libre.
- **Fichier Atelier Roman (.json)** : un roman exporté, une sauvegarde complète ou une copie de sauvegarde.
- **Le format structuré `atelier-roman-import`** (version 1), pour un roman préparé avec une IA externe : brief, personnages, lieux, fils narratifs, chronologie, chapitres et scènes. Les identifiants sont recréés et les références remappées.

Un aperçu (titre modifiable, langue détectée, nombre de chapitres, de scènes et de mots, premières lignes) est toujours affiché avant la création. Un roman existant n'est jamais remplacé sans votre choix explicite : *Remplacer*, *Importer comme copie* ou *Ignorer*. Taille maximale : 25 Mo. Les formats .doc, .odt, .rtf et .pdf ne sont pas lus : enregistrez d'abord le document en .docx.

## Sauvegardes et restauration

- Les romans sont enregistrés dans le navigateur à chaque modification, puis **copiés sur le disque** quelques secondes plus tard, dans `Documents\Atelier Roman\Sauvegardes` : une copie « la plus récente » et **une copie par jour pendant 30 jours** pour chaque roman. Ce dossier est en dehors de l'application : une mise à jour ou une réinstallation n'y touche pas. Vous pouvez le choisir avec `ATELIER_BACKUP_DIR` dans `.env.local`.
- Si le navigateur perd ses données, la **Bibliothèque** signale les romans retrouvés dans les sauvegardes et propose de les restaurer. Un roman déjà présent n'est jamais écrasé.
- **Réglages › Sauvegardes** liste chaque roman sauvegardé et ses versions quotidiennes. Restaurer une version se fait *comme copie* (rien d'autre ne change) ou *à la place* de la version actuelle, après confirmation ; la version remplacée est d'abord gardée dans les sauvegardes.
- Supprimer un roman de la bibliothèque laisse sa copie sur le disque.
- **Tout exporter (.json)** crée un fichier unique à garder ailleurs (clé USB, autre ordinateur) ; il se réimporte depuis *Importer*.
- Les sauvegardes utilisent le navigateur de ce PC. Si vous changez de navigateur, restaurez vos romans depuis la Bibliothèque ou importez votre export.

## Mises à jour

**Réglages › Mises à jour**, puis *Rechercher une mise à jour* et *Installer*. Atelier Roman s'arrête quelques minutes, installe la nouvelle version, la prépare et redémarre ; la page se recharge seule. Vos romans, vos sauvegardes et vos clés d'IA sont conservés. En cas d'échec, l'ancienne version est remise en place.

Le dépôt du code étant privé, il faut une seule fois un **jeton GitHub** (*fine-grained personal access token*) :

1. Sur GitHub : *Settings › Developer settings › Fine-grained tokens › Generate new token* (le lien est dans les Réglages).
2. *Repository access* : uniquement `GreGHouSeTM/atelier-roman`. *Permissions* : **Contents : Read-only**.
3. Collez le jeton dans *Accès GitHub*. Il est chiffré par Windows pour votre compte (`%APPDATA%\AtelierRoman\update-config.json`), hors du dossier de l'application, et n'est jamais réaffiché.

**Première mise à jour depuis la version 0.2.13 ou antérieure.** C'est l'ancienne version qui installe la nouvelle : elle n'attend que 6 minutes le redémarrage, alors que la nouvelle version doit être préparée une première fois (installation des composants puis préparation, plusieurs minutes sur un PC lent). Si cette installation annonce un échec (l'ancienne version est alors remise en place) ou si rien ne répond après 15 minutes, ne la relancez pas : faites cette mise à jour à la main, comme décrit ci-dessous ; la nouvelle version se prépare alors sans limite de temps à son premier lancement. Les mises à jour suivantes n'ont plus cette limite.

Sans jeton, mettez à jour à la main : arrêtez Atelier Roman, remplacez les fichiers du dossier de l'application par ceux de la nouvelle archive (en gardant `.env.local`), puis relancez `START-ATELIER.vbs` ; la nouvelle version est préparée automatiquement.

## En cas de problème

| Symptôme | Que faire |
| --- | --- |
| Rien ne s'ouvre après le double-clic | Ouvrez la fenêtre « Atelier Roman » dans la barre des tâches, ou lancez `START-WINDOWS.bat` pour lire le message. |
| « Node.js est introuvable » | Installez Node.js 22 LTS, puis relancez. |
| « L'installation des composants a échoué » | Vérifiez la connexion Internet (nécessaire au premier lancement et après une mise à jour), puis relancez. |
| « La préparation de la version de production a échoué » | Atelier Roman démarre quand même, en mode développement (plus lent). Signalez le message affiché. |
| L'assistant répond « clé manquante » ou « clé refusée » | Réglages › Intelligence artificielle › Tester la connexion. |
| Mes romans ont disparu du navigateur | Ouvrez la Bibliothèque : elle propose de les restaurer depuis les sauvegardes. Sinon, Réglages › Sauvegardes. |
| Une mise à jour ne se termine pas | Ne la relancez pas. Lisez `%APPDATA%\AtelierRoman\Logs\update-latest.log`, puis relancez `START-WINDOWS.bat`. |
| Le port 3000 est occupé | Une autre copie d'Atelier Roman tourne peut-être : `STOP-ATELIER.vbs`, puis relancez. |

## Pour les développeurs

Prérequis : Node.js 22+. Installation : `npm install`.

```bash
npm run dev        # serveur de développement sur http://127.0.0.1:3000
npm run build      # compilation de production
npm run start      # serveur de production (après build)
npm run app        # build puis start, comme le lanceur Windows
npm run typecheck  # vérification TypeScript
npm run test:e2e   # tests de bout en bout (Playwright, IA simulée)
npm run build:web  # version web : site statique dans out/ (BASE_PATH=/chemin pour un autre préfixe)
```

- Version web : `NEXT_PUBLIC_AI_PROVIDER=mock npm run build:web` puis `npx playwright test -c playwright.web.config.ts` (le site est servi par `tests/tools/serve-web.mjs` comme sur GitHub Pages). Dans cette version, les routes de `src/app/api` s'exécutent dans le navigateur via `src/lib/web/router.ts` ; les clés sont dans le `localStorage`, les sauvegardes dans un dossier choisi (File System Access API), et les pages d'un roman sont servies sous `/projects/_/…?p=<id>` (voir `src/lib/routes.ts`).

- `AI_PROVIDER=mock` lance l'application en mode démonstration : l'IA répond avec des exemples, sans clé ni réseau. Les tests l'utilisent.
- `E2E_PROD=1 npm run test:e2e` teste la version de production (lancez `npm run build` avant). L'intégration continue (`.github/workflows/ci.yml`) fait : typecheck, build, puis tests sur la version de production.
- `ATELIER_ENV_FILE=/chemin/env` fait écrire les réglages d'IA dans un autre fichier que `.env.local` (utilisé par les tests).

Documentation : [architecture](docs/ARCHITECTURE.md), [guide d'ingénierie et de design](docs/ENGINEERING.md), [feuille de route](docs/ROADMAP.md).
