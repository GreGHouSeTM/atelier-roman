# Architecture technique — Atelier Roman

## Architecture de l'incrément actuel

- Next.js App Router / React / TypeScript.
- Routes serveur pour les appels Gemini et la conversion MOBI.
- SDK officiel `@google/genai` (branche 3.x) et Interactions API.
- `store: false` sur les interactions : la mémoire de roman reste dans Atelier Roman, sans historique de conversation Gemini nécessaire. Ce paramètre n’est pas une garantie d’absence de tout traitement ou journal technique du fournisseur.
- IndexedDB via `idb` pour les projets locaux dans le navigateur.
- Fiches, chapitres et scènes stockés sous des identifiants stables.
- Adaptateur de persistance isolé dans `src/lib/storage.ts`.
- Adaptateur IA isolé dans `src/lib/gemini.ts`.
- Génération locale orchestrée par la page de génération, avec sauvegarde après chaque scène.
- EPUB 3 construit côté navigateur avec JSZip.
- PDF préparé avec une page HTML d'impression contrôlée.
- MOBI converti côté serveur local en appelant `ebook-convert` de Calibre.
- Traductions centralisées dans `src/lib/i18n.ts`, complétées par des libellés locaux `tr()` dans les modules métier.

## Pourquoi IndexedDB dans la première version

L'application est une web app locale exécutée dans un navigateur. IndexedDB permet de garder les données dans le profil du navigateur sans nécessiter une installation native SQLite ou des modules natifs Windows. La limite doit être clairement visible : effacer les données du navigateur peut supprimer les projets. La sauvegarde JSON fait donc partie du flux normal d'utilisation.

Le contrat de stockage reste derrière `storage.ts`, ce qui permet une évolution ultérieure vers SQLite via une enveloppe desktop ou vers un backend cloud.

## Flux de génération de scènes

1. Le navigateur charge un projet et construit la liste des scènes non rédigées.
2. Il transmet une scène, la bible pertinente, les personnages, les lieux et un extrait récent à une route serveur.
3. La route appelle Gemini et ne retourne que le texte de la scène.
4. Le navigateur ajoute le texte à la scène et l'enregistre dans IndexedDB.
5. La reprise saute les scènes qui contiennent déjà du texte.

Dans cette version, la boucle de génération dépend de l'onglet ouvert. Les résultats déjà enregistrés sont durables ; la génération en arrière-plan après fermeture du navigateur sera assurée par un worker persistant dans un incrément ultérieur.

## Sécurité

- `GEMINI_API_KEY` est lue uniquement dans les routes serveur.
- Aucun secret avec préfixe `NEXT_PUBLIC_`.
- Les projets ne sont pas envoyés à GitHub.
- L'IA est appelée à la suite d'une action explicite.
- La route MOBI utilise `execFile` sans shell et des fichiers temporaires nettoyés après conversion.

## Cible cloud

- Identifiants UUID et horodatages pour les entités.
- Repository pattern pour les données.
- PostgreSQL et stockage objet lors de l'ajout du cloud.
- Résolution explicite des conflits au niveau scène lors de la synchronisation multi-appareils.
- Chiffrement et règles de conservation à définir avant toute mise en production.

## API IA

Gemini est le premier fournisseur via un adaptateur indépendant. Les sorties JSON sont extraites puis validées côté serveur. Les erreurs de fournisseur ne doivent jamais corrompre le manuscrit. Les opérations de génération restent idempotentes au niveau des scènes sauvegardées.
