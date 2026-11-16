# Team brief — finishing "Atelier Roman" (read fully before doing anything)

You are one of six senior engineers/designers working IN PARALLEL to bring "Atelier Roman" to a finished,
shippable state. Atelier Roman is a local-first novel-writing studio (Next.js 16 App Router, React 19, TypeScript,
IndexedDB, Gemini/Groq) used by a French-speaking author on Windows 11 in the browser. The owner's demand, verbatim in spirit:
"each part must reach a professional level worthy of an Apple app — design, features, simplicity, efficiency.
Powerful in depth, extremely simple on the surface. The manuscript at the centre, the AI as a real editorial partner.
Stop piling up independent features: make them work together. Don't be lazy; think everything through so it is coherent."

A lead engineer has already rebuilt the foundation (design system, shell, shared project state, AI engine, backups)
and reorganised the routes. The pages you own still contain the OLD implementation: it compiles but is visually broken
because it uses CSS classes that no longer exist. Your job is to REBUILD your area on the new foundation — keeping every
useful capability of the old code, removing clutter, and adding what is specified in your assignment.

## Mandatory reading, in this order

1. `docs/ENGINEERING.md` — THE CONTRACT (product principles, architecture, design system, vocabulary, quality bar). Follow it to the letter.
2. `src/app/globals.css`, `src/components/ui/*` — the design system you must build with.
3. `src/components/project/ProjectProvider.tsx`, `src/components/AppShell.tsx`, `src/components/Providers.tsx`.
4. `src/lib/types.ts`, `src/lib/text.ts`, `src/lib/revisions.ts`, `src/lib/ai-client.ts`, `src/lib/ai/provider.ts`, `src/lib/ai/context.ts`, `src/lib/chat.ts`, `src/lib/storage.ts`, `src/lib/backup-client.ts`.
5. The old code of your area (your pages as they are now, plus `docs/legacy/globals.legacy.css` if you need to see how something looked,
   and `tests/e2e/legacy/author-workflows.spec.ts.txt` for the behaviours the old tests protected — port the scenarios relevant to your area).

## Working environment

- You work in your own git worktree (an isolated copy of the repo on its own branch). Other engineers cannot see your files and you cannot see theirs.
  The lead merges all branches at the end, so FILE OWNERSHIP IS STRICT (see below).
- Setup once: `npm install --no-audit --no-fund`.
- Your dev server (your port is exclusive, given in your assignment), run it in the background:
  `PORT=<port> AI_PROVIDER=mock ATELIER_BACKUP_DIR=/tmp/atelier-backups-<port> npx next dev --hostname 127.0.0.1 --port <port>`
  `AI_PROVIDER=mock` makes every AI route answer instantly with the `mock` value of the route (no key needed). Every AI route you own MUST provide realistic mocks.
- Screenshots (you MUST look at your own screens — use the Read tool on the PNG):
  `node --experimental-strip-types tests/tools/shot.mts /projects/sample-novel/<route> /tmp/<name>.png --port <port> [--dark] [--width 390] [--full] [--click "text"] [--eval "js"]`
  The tool seeds the sample novel (`tests/e2e/fixture.ts`, id `sample-novel`). For richer scenarios write a small Playwright script of your own under /tmp.
  A pre-installed Chromium is at `/opt/pw-browsers/chromium` (already wired in `playwright.config.ts` and the shot tool). Never run `playwright install`.
- Tests: `PORT=<port> npx playwright test <your-spec-name>` (reuses your running dev server). Pass `--trace off` is already the default.
- Type check: `npx tsc --noEmit`. Before finishing: stop your dev server and run `npx next build` — it must pass.

## File ownership (strict)

- You may create, rewrite or delete ONLY the files listed as yours in your assignment.
- FROZEN shared files — do not edit: `src/app/globals.css`, `src/app/layout.tsx`, `src/components/ui/**`, `src/components/AppShell.tsx`,
  `src/components/Providers.tsx`, `src/components/project/**`, `src/lib/text.ts`, `src/lib/chat.ts`, `src/lib/ai-client.ts`, `src/lib/ai/**`,
  `src/lib/storage.ts`, `src/lib/backup-client.ts`, `src/lib/revisions.ts`, `src/lib/text-annotations.ts`, `tests/e2e/helpers.ts`, `tests/e2e/fixture.ts`,
  `tests/tools/**`, `playwright.config.ts`, `docs/ENGINEERING.md`, `next.config.ts`, `tsconfig.json`.
- `src/lib/types.ts`: ADDITIVE ONLY — you may add new optional fields / new types needed to persist your feature, placed right next to the related type
  (not at the end of the file), each with a doc comment. Never rename or remove anything.
- `package.json`: do not touch, except adding a dependency you genuinely need (say so in your report). Prefer zero new dependencies.
- If you think a frozen file needs a change (missing token, missing component, bug): do NOT edit it. Work around it inside your own files
  and list it under "Foundation requests" in your final report. Exception: a real bug that blocks you — report it and patch minimally, clearly flagged.
- Links to other areas: use the URL contract in ENGINEERING.md §1. Never import code from another area's folder.

## Quality bar (this is what "finished" means)

- **Design**: restrained, calm, precise — macOS/iPadOS feeling. Generous whitespace, strong typographic hierarchy, few borders, no decoration for
  its own sake, no gratuitous gradients, no emoji, no ALL-CAPS labels except the tiny `.eyebrow`. Every state is designed: loading, empty, busy, error,
  success, disabled, long content, very long titles, zero data, lots of data.
- **Simplicity**: ruthlessly remove options the author does not need. One primary action per screen. Secondary actions go in `Menu`s or disclosure sections.
  If you hesitate between two designs, choose the one with fewer controls on screen.
- **Works for real**: every button does what it says, persists through `useProject()`, survives a page reload, and never loses text.
  No dead buttons, no "coming soon", no placeholders, no TODO left in the code.
- **Three languages** via `tr(fr, en, ru)` — French is the reference and must be impeccable (accents, typography « », apostrophes ’ are welcome in copy).
- **Responsive**: 390 px to 1920 px, no horizontal page scroll. **Dark and light** both excellent (tokens only, no hard-coded colours).
- **Accessible**: keyboard operable, labelled controls, visible focus, sensible focus management in dialogs.
- **Code**: readable React, small components in your folder, CSS Modules for your styles, no `any`, no eslint-disable, no console.log, no dead code,
  no copies of helpers that exist in the foundation.
- **Verification loop (mandatory)**: build → screenshot (light, dark, 390 px, and each important state) → LOOK at the screenshot with a demanding
  design reviewer's eye → fix → repeat. Do at least two full polish passes after "it works". Exercise your flows end to end in a real browser
  through Playwright scripts, including reload-and-check-persisted. Then write lasting e2e tests in `tests/e2e/<your-area>.spec.ts` covering the main flows.

## Commit as you go (mandatory)

Work can be cut off at any time. After EVERY milestone (a screen renders, a flow works, tests added, a polish pass) run
`npx tsc --noEmit` and make a WIP commit on your worktree branch: `git add -A && git commit -m "wip(<area>): <what>"`.
Never hold more than ~30 minutes of uncommitted work.

## Before you start

Check that `git log -1 --oneline` shows the foundation commit ("Rebuild the foundation…" or later) and that `docs/ENGINEERING.md` exists.
If not, run `git reset --hard claude/clever-goodall-6lpc8w` (your branch holds no work yet) — or stop and report.

## Finishing

1. `npx tsc --noEmit` passes, `npx next build` passes, your e2e spec passes (and `tests/e2e/shell.spec.ts` still passes).
2. Kill your dev server and any browser you started.
3. Commit everything on your worktree branch: `git add -A && git commit -m "<clear message>"` (several commits are fine). Do NOT push. Do NOT open a pull request.
4. Final report (plain text, concise): branch name and worktree path; what you built (by screen); notable design decisions; anything you removed and why;
   new dependencies; changes to `types.ts`; Foundation requests; known limitations (be honest — say plainly what is not done or not verified).

Work autonomously until your area is truly finished. Do not ask questions: make the decision a great product team would make and note it in the report.
Do not spawn sub-agents; do the work yourself.
