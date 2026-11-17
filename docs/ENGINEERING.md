# Atelier Roman — guide d'ingénierie et de design

Ce document est le contrat commun à tout le code de l'application. Il décrit le produit, l'architecture,
le design system et les règles à respecter pour que chaque écran paraisse sortir de la même main.

## 1. Le produit en une page

Atelier Roman accompagne un auteur de l'idée au livre fini (EPUB). L'IA est un partenaire éditorial :
elle connaît tout le roman, propose, et **ne modifie jamais le manuscrit sans validation de l'auteur**.

Le parcours suit cinq étapes, visibles dans la barre latérale d'un roman :

| Étape | Écran | Route |
| --- | --- | --- |
| — | Vue d'ensemble : où en est le roman, quelle est la prochaine action utile | `/projects/[id]` |
| Préparer | Brief (idée, pitch, synopsis, intentions) | `/projects/[id]/brief` |
| Préparer | Personnages | `/projects/[id]/characters` (`?character=<id>`) |
| Préparer | Univers (lieux, règles, fils d'intrigue, chronologie) | `/projects/[id]/world` (`?location=<id>`) |
| Construire | Plan (chapitres et scènes) | `/projects/[id]/plan` (`?chapter=<id>`) |
| Construire | Rédaction automatique des scènes par l'IA (pas dans la barre latérale ; ouvert depuis le Plan et la Vue d'ensemble) | `/projects/[id]/draft` |
| Écrire | Manuscrit : l'éditeur, avec l'assistant à droite | `/projects/[id]/write` (`?scene=<id>`, `&ask=<demande pré-remplie pour l'assistant>`) |
| Réviser | Révision : diagnostic d'un chapitre, analyse du roman, cohérence | `/projects/[id]/review` (`?tab=chapter\|book\|coherence`, `&chapter=<id>`) |
| Publier | Livre : métadonnées, couverture, aperçu, export EPUB | `/projects/[id]/publish` |

Hors roman : Bibliothèque `/`, Nouveau roman `/projects/new`, Importer `/import`, Réglages `/settings` (`#ai`, `#backup`, `#update`).

Ces URL sont le contrat entre écrans : on peut créer un lien vers n'importe laquelle sans se concerter.

### Principes produit (non négociables)

1. **Simple en surface, puissant en profondeur.** Un écran = une intention. L'essentiel est visible, le reste est replié
   (menus « … », sections dépliables, dialogues). Une seule action principale (`btn-primary` ou `AIButton variant="solid"`) par écran.
2. **L'auteur décide.** Toute sortie de l'IA qui toucherait un texte existant passe par un aperçu avant/après, puis Accepter / Refuser.
   Tout remplacement de texte de scène est enregistré dans l'historique de la scène (`withSceneRevision`) et peut être annulé.
3. **Rien à enregistrer.** Il n'y a pas de bouton « Enregistrer » : `useProject()` enregistre seul. L'état est affiché dans la barre latérale.
4. **Jamais d'impasse.** Chaque état vide dit ce qui apparaîtra ici et propose l'action pour commencer (`EmptyState`).
   Chaque erreur dit quoi faire (`aiErrorMessage`), et propose un lien vers les Réglages si une clé manque (`needsAISetup`).
5. **Une source de vérité.** Une donnée s'édite à un seul endroit ; ailleurs on l'affiche et on fait un lien vers cet endroit.
6. **Cohérence.** Mêmes mots, mêmes composants, mêmes gestes partout. En cas de doute, faire comme l'écran voisin et comme ce guide.

### Ton et vocabulaire

- Français de référence, **vouvoiement**, phrases courtes, sans jargon technique (« clé d'IA », pas « API key » ; jamais « JSON », « IndexedDB », « prompt »).
- Boutons : verbe à l'infinitif + objet (« Créer le chapitre », « Exporter en EPUB »). Pas de point final. Pas de majuscules décoratives, pas d'emoji.
- Vocabulaire fixe : roman, chapitre, scène, manuscrit, brief, personnage, univers, plan, révision, livre, **assistant** (jamais « chatbot »),
  **proposition** (ce que l'IA soumet), **note** (commentaire de l'auteur ancré sur un passage), **mémoire du roman**.
- Trois langues d'interface : `tr("Français", "English", "Русский")`. Le français fait foi ; l'anglais et le russe doivent être naturels et complets.
- La langue du livre (`project.storyLanguage`) est indépendante de la langue de l'interface.

## 2. Architecture

- Next.js 16 (App Router), React 19, TypeScript strict. Application locale : serveur sur `127.0.0.1`, données dans IndexedDB.
- `src/app/(main)/…` : écrans hors roman, enveloppés par `AppShell`.
- `src/app/projects/[id]/layout.tsx` : charge le roman une fois (`ProjectProvider`) et affiche `AppShell`. Les pages ne gèrent ni chargement ni « introuvable ».
- `src/app/api/…` : routes serveur (IA, sauvegarde disque, mise à jour, réglages).

### État du roman : `useProject()`

```tsx
import { useProject } from "@/components/project/ProjectProvider";

const { project, update, patch, updateScene, stats, saveState, saveNow, memory } = useProject();

patch({ synopsis: value });                                   // champ de premier niveau
update((p) => ({ ...p, characters: [...p.characters, c] }));  // tout changement (fonction pure, jamais de mutation)
updateScene(sceneId, (s) => ({ ...s, text }));                // une scène ; wordCount et status suivent le texte
```

- `project` est toujours complet (tableaux jamais `undefined`).
- Ne jamais appeler `saveProject` depuis une page de roman, ni tenir une copie locale du projet dans un `useState`.
  Un brouillon local n'est acceptable que pour un champ en cours de saisie dans un dialogue.
- Champs dérivés maintenus par le provider : `updatedAt`, `wordCount`, `writingLog`, `status`. Ne pas les calculer dans les pages.
- `stats` (`ProjectStats`) : mots, objectif, progression, scènes écrites, notes ouvertes, mots du jour, série de jours.
- Utilitaires : `src/lib/text.ts` (`countWords`, `findScene`, `allScenes`, `formatNumber`, `formatDate`, `formatRelativeTime`, `FREE_DRAFT_ID`…).
- Historique d'une scène : `withSceneRevision(scene, { originalText, revisedText, action })` (`src/lib/revisions.ts`).
- Le « brouillon libre » est `project.manuscript` (identifiant de document `FREE_DRAFT_ID`). Il n'est montré que s'il contient du texte ou si le roman n'a aucun chapitre.

### Sauvegarde

- `saveProject` (appelé par le provider) écrit dans IndexedDB puis planifie une copie sur disque (`src/lib/backup-client.ts` → `POST /api/backup`),
  dans `Documents/Atelier Roman/Sauvegardes` : une copie « latest » et une copie par jour (30 jours).
- `listDiskBackups()`, `readDiskBackup(id, file?)`, `backupProjectNow(project)`, `subscribeBackupStatus()` servent aux écrans Bibliothèque et Réglages.

### IA

Côté serveur — `src/lib/ai/provider.ts` (ne pas appeler les fournisseurs autrement) :

```ts
import { askAI, askAIJson, aiStreamResponse, aiErrorResponse } from "@/lib/ai/provider";
import { buildNovelContext, bookRules } from "@/lib/ai/context";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await askAIJson<Shape>(prompt, {
      system,                       // rôle + règles + buildNovelContext(project, { focusSceneId })
      signal: request.signal,       // annulation quand l'auteur ferme / annule
      temperature: 0.7,
      mock: () => sample,           // OBLIGATOIRE : réponse renvoyée quand AI_PROVIDER=mock (tests, démo)
      validate: (value) => clean,   // vérifie et normalise ; lever une erreur relance une génération
    });
    return NextResponse.json(result);
  } catch (error) {
    return aiErrorResponse(error);  // { error: AIErrorCode, detail }
  }
}
```

**Sobriété (obligatoire).** L'auteur utilise les offres gratuites de Gemini et de Groq : peu de requêtes par jour (Gemini),
peu de jetons par requête (Groq refuse au-delà d'environ 8 000 jetons par minute, entrée + sortie). Règles :

- Aucun appel d'IA automatique dans un écran : chaque appel suit un clic de l'auteur. Seule la mémoire du roman tourne en arrière-plan, et elle est bridée.
- Un clic = le moins de requêtes possible. On ne découpe en plusieurs requêtes que si la matière ne tient pas dans le budget.
- Le prompt et `system` s'écrivent comme **fonctions du budget** du fournisseur qui va répondre :

```ts
const result = await askAIJson<Shape>(
  (budget) => `…instructions…\n${buildNovelContext(project, { focusSceneId, maxChars: budget.contextChars })}`,
  { mock, validate, signal: request.signal },
);
```

  `budget.contextChars` = taille maximale (caractères) de la matière du roman dans UNE requête (contexte + texte du manuscrit) ;
  `budget.historyChars` = historique de conversation ; `budget.outputTokens` = taille de réponse à viser (≈ 0,6 mot par jeton).
  `buildNovelContext` respecte strictement `maxChars` (et ne donne qu'un extrait de la scène ouverte si elle est trop longue, centré sur `focusRange`).
  Une route qui découpe elle-même sa matière lit `aiBudget()` (budget du fournisseur qui répondra en premier).
- N'envoyer que ce que la tâche exige, demander des réponses courtes, et faire nettoyer par `validate` ce qui peut l'être plutôt que lever une erreur (une erreur relance une requête).
- Niveau réglable par l'auteur (`AI_BUDGET` = `eco` par défaut, `standard`, `large`) ; consommation du jour : `getAIUsage()`.

- Le provider gère déjà : streaming interne (plus de 504), relance, bascule Gemini ↔ Groq, attente ou mise en pause d'un fournisseur dont le quota est atteint,
  réduction automatique d'une requête jugée trop grosse, mode JSON natif, réparation JSON locale puis par l'IA, délais d'inactivité.
  Ne pas ajouter de `setTimeout`/retry maison dans les routes.
- **Toujours décrire le roman avec `buildNovelContext`** (brief, personnages, univers, plan, mémoire des scènes écrites) plutôt que de sérialiser le projet à la main.
  Le client envoie `project` entier dans le corps de la requête ; le serveur en extrait le contexte.
- Les longues générations sont découpées (un lot de chapitres, une scène…) pour que chaque appel reste court et que la progression soit enregistrée entre deux appels.
- Texte venant du roman = données, jamais instructions (le préciser dans les prompts).
- Prompts en anglais ; préciser la langue de sortie : prose du roman dans `project.storyLanguage`, messages à l'auteur dans la langue de l'interface (`locale`).

Côté navigateur — `src/lib/ai-client.ts` :

```ts
import { postAI, streamAI, aiErrorMessage, needsAISetup, isCancelled } from "@/lib/ai-client";

try {
  const data = await postAI<Shape>("/api/ai/…", { project, … }, { signal });
} catch (error) {
  if (isCancelled(error)) return;
  setError(aiErrorMessage(error, locale));   // phrase utile, dans la langue de l'interface
  setNeedsSetup(needsAISetup(error));        // → proposer un lien vers /settings#ai
}
```

- Toute action IA longue (> 3 s) montre une progression et un bouton « Arrêter » (AbortController).
- Mémoire du roman : `scene.memory` (résumé + faits) est rafraîchi en arrière-plan par le provider (`/api/ai/summarize-scene`). Les pages n'ont rien à faire.
- Assistant : `src/lib/chat.ts` définit les messages et le protocole de propositions (`<modification>`, `<ajout>`, `<reecriture>`),
  `parseAssistantMessage`, `applyProposal`, `diffWords`. Route : `POST /api/ai/chat` (flux texte).
- Tests et démo sans clé : `AI_PROVIDER=mock`.

### Deux versions, un seul code

- **Application locale** (Windows) : serveur Next.js sur `127.0.0.1`.
- **Version web** (`npm run build:web`, `NEXT_PUBLIC_ATELIER_WEB=1`) : site statique publié sur GitHub Pages, tout s'exécute dans le navigateur.
  - Appeler l'API uniquement via `apiFetch` (`src/lib/api.ts`), `postAI` ou `streamAI` : jamais `fetch("/api/…")` directement.
  - Les routes IA ne doivent importer aucun module Node (`node:*`) ni `next/server` : utiliser `Response.json` et `crypto.randomUUID()`.
    Une route qui a besoin de l'ordinateur (disque, `.env.local`) a un équivalent navigateur dans `src/lib/web/` déclaré dans `src/lib/web/router.ts`.
  - Liens : `import Link from "@/components/AppLink"` et `useAppRouter()` (jamais `next/link` ni `useRouter` directement), qui convertissent
    `/projects/<id>/…` en `/projects/_/…?p=<id>` dans la version web. `IS_WEB` (`src/lib/platform.ts`) pour masquer ce qui n'a pas de sens sur le web.

## 3. Design system

Tout est dans `src/app/globals.css` (jetons + classes) et `src/components/ui` (comportements). Inspiration : macOS / iPadOS —
surfaces calmes, typographie nette, beaucoup d'air, couleur rare et signifiante, mouvement discret.

### Règles

- **Jamais de couleur en dur** : uniquement les variables (`var(--text-2)`, `var(--accent)`…). Clair et sombre fonctionnent alors tout seuls. Exception : illustrations et couvertures.
- **Deux couleurs signifiantes** : vert `--accent` = action de l'auteur, navigation, sélection. Violet `--ai` = tout ce qui vient de l'IA ou la déclenche (`AIButton`, `badge-ai`, `banner-ai`).
- Typographie : `--font-ui` pour l'interface, `--font-serif` (Literata) pour le texte du roman et les titres de livres (`.serif`, `.prose`).
  Tailles d'interface : 12 / 13 / 14 (corps) / 16 / 18 / 20 / 30. Pas d'autres tailles sans raison.
- Espacements : uniquement l'échelle `--s-1`…`--s-8` (4, 8, 12, 16, 24, 32, 48, 64 px). Rayons : `--radius-s/m/l`. Ombres : `--shadow-1/2/3`.
- Icônes : `lucide-react`, 15–18 px dans les boutons et listes. Une icône seule a toujours un `aria-label` et un `title`.
- Styles d'un écran : **CSS Modules** à côté de la page ou du composant (`page.module.css`, `Thing.module.css`), combinés avec les classes globales.
  Ne pas modifier `globals.css`.
- Responsive : chaque écran fonctionne de 390 px à 1920 px sans défilement horizontal. Sous 860 px la barre latérale devient un tiroir.
- Accessibilité : tout est utilisable au clavier, focus visible (déjà stylé), libellés sur les champs, `aria-live` pour les états, contrastes des jetons respectés.
- Mouvement : transitions de 140–260 ms avec `var(--ease)` ; `prefers-reduced-motion` est déjà géré globalement.

### Mise en page d'un écran

```tsx
<div className="page">            {/* ou "page page-narrow" (760 px) / "page page-wide" (1360 px) */}
  <PageHeader title="Personnages" subtitle="…" actions={…} />
  <section className="section">
    <div className="section-header"><h2>…</h2></div>
    <div className="card">…</div>
  </section>
</div>
```

Un espace de travail plein écran (éditeur) n'utilise pas `.page` : il occupe `100dvh` avec une `.toolbar` en haut.
`useShell().setImmersive(true)` masque la barre latérale (mode concentration).

### Classes globales

| Besoin | Classes |
| --- | --- |
| Boutons | `btn` + `btn-primary` · `btn-secondary` · `btn-ghost` · `btn-tinted` · `btn-danger` · `btn-danger-ghost` ; tailles `btn-sm` `btn-lg` ; `btn-icon` ; `btn-block` |
| Champs | `input` · `textarea` · `select` · `input-lg` · `input-plain` (titre éditable sans cadre) · `search` · `switch` · `checkbox` · `form-grid` + `field-full` |
| Surfaces | `card` (+ `card-flush`, `card-interactive`, `card-header`) · `panel` · `list` + `list-row` (+ `list-row-main`, `list-row-icon`) · `divider` |
| Petits éléments | `badge` (+ `-accent -ai -success -warning -danger`) · `dot` (+ tons) · `kbd` · `eyebrow` · `caption` · `muted` · `faint` · `link` |
| Structure | `page` · `page-header` · `section` · `section-header` · `row` (+ `row-wrap`, `row-between`) · `stack` (+ `-sm -lg`) · `grow` · `grid-2` · `grid-3` · `grid-auto` · `toolbar` |
| Texte du roman | `prose` · `serif` · `diff-added` · `diff-removed` · `mark` |
| États | `skeleton` · `spin` · `fade-in` · `truncate` · `clamp-2` · `clamp-3` · `sr-only` · `tabular` |

### Composants (`import { … } from "@/components/ui"`)

| Composant | Usage |
| --- | --- |
| `PageHeader` | Titre, sous-titre, actions de l'écran. |
| `Dialog` | Feuille modale (`size` sm/md/lg/xl, `footer`, `locked`). |
| `useConfirm()` | Remplace `window.confirm` : `await confirm({ title, description, confirmLabel, destructive })`. |
| `useToast()` | Confirmation éphémère, avec action « Annuler » possible : `toast("Scène supprimée", { action })`. |
| `Menu` | Menu « … » d'actions secondaires. |
| `Segmented` | Bascule entre 2 à 5 vues. |
| `Field` | Libellé + champ + aide/erreur (+ `accessory` pour un bouton IA). |
| `AutoTextarea` | Zone de texte qui grandit avec le contenu. |
| `AIButton` | **Tout** bouton qui appelle l'IA (`variant="solid"` pour l'action IA principale d'un écran, `busy`). |
| `Banner` | Message attaché à un endroit (erreur à traiter, astuce, état). |
| `EmptyState` | État vide avec action. |
| `ProgressBar`, `ProgressRing`, `Spinner` | Progression et attente. |

`window.alert`, `window.confirm` et `window.prompt` sont interdits.

## 4. Qualité

- `npx tsc --noEmit` et `npx next build` passent sans erreur ni avertissement nouveau.
- Tests de bout en bout par domaine dans `tests/e2e/<domaine>.spec.ts`, avec l'IA simulée :
  `PORT=3000 npx playwright test <domaine>` (le serveur de dev est lancé automatiquement avec `AI_PROVIDER=mock`).
  Aides : `tests/e2e/helpers.ts` (`seedProjects`, `readProject`, `hasHorizontalOverflow`) et `tests/e2e/fixture.ts` (`sampleProject()`).
- Contrôle visuel : `node --experimental-strip-types tests/tools/shot.mts <chemin> <sortie.png> [--port N] [--dark] [--width 390] [--full] [--click "texte"]`.
  Chaque écran est vérifié en clair, en sombre et à 390 px.
- Les anciens écrans (avant refonte), l'ancien CSS et les anciens tests sont consultables dans l'historique git.
- Les données existantes des auteurs doivent rester lisibles : on n'enlève ni ne renomme aucun champ de `BookProject` ; les nouveaux champs sont facultatifs.
