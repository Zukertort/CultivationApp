# CLAUDE.md

Guidance for Claude Code working in this repository.

## What this is

A xianxia-themed life gamification app (a deeper Habitica). The source of
truth for the game design is docs/design.md: the design checklist, the New
to-dos, the Roadmap, and the "Rulings" section of settled decisions. Apply
rulings without asking again, and add new rulings there.

Where code and a ruling disagree, the ruling wins: fix the code. Where code and the rest of docs/design.md disagree, ask before changing either.

## Working method

- Work through the MVP queue in docs/design.md, one branch per item. When
  `pnpm gate` (test, typecheck, lint, sim, check:release with the web smoke
  test) passes on the committed branch, merge to main and push with
  `pnpm land`, without waiting: that is standing approval. Never merge
  without it (ruling 285).
- Stop and ask only for:
  - the designer's decisions (art style, art and sound sources, balance
    choices marked as theirs);
  - a change that would contradict a ruling;
  - a check that still fails after reasonable attempts;
  - anything that could lose or alter the real log or the release keystore.
- Minor gaps: take a sensible default and record it as a ruling marked
  "(default, to review)".
- Anything that needs the phone goes to the "Phone test queue" in
  docs/design.md instead of stopping.
- One report per session, at the end: what merged, the defaults taken, the
  phone test queue, and what is blocked on the designer.
- Modularity: ruling 194 (schema ← rules ← narrative, scenarios, app, server and tools; rules
  split by domain; app code by feature, features importing each other only
  through their index; an error boundary per tab screen; no refactoring for
  its own sake).

## Non-negotiable architecture rules

1. **Events are the only source of truth.** Never store derived numbers (Qi,
   gold, tier, food, demon HP, soul color, durability). Derive them by
   replaying events through `@cultivation/rules`.
2. **The rules engine is pure and deterministic.** In `packages/rules`:
   no `Date.now()`, no `Math.random()`, no I/O, no dependencies beyond
   `@cultivation/schema`. Time comes from event timestamps or `advanceTo`.
   Random outcomes are rolled by the server and stored inside the event.
3. **One implementation of the game math.** The app, server and simulator all
   import `@cultivation/rules`. Never reimplement a rule elsewhere, including
   in Python analysis code.
4. **Every tunable number lives in `packages/rules/src/config.ts`.** Changing
   the balance means bumping `version` in the config, not editing state.
5. **Every event carries `userId`.** Single-player today, multi-user later.

## Layout

- `packages/schema` — Zod event schemas and types
- `packages/rules` — engine, config, tests
- `packages/narrative` — the storyteller's privacy filter, continuity, request, prompt and answer check (pure; rulings 262-282). A new event type must be classified in `src/facts.ts`
- `packages/scenarios` — persona habits and the dev scenarios, shared by the simulator and the app's dev build
- `tools/sim` — economy simulator (writes CSV to `tools/sim/out/`, gitignored)
- `apps/mobile` — Expo app: routes in `src/app`, feature code in `src/features/<feature>`, shared code in `src/lib`, dev-only code (scenario loader, admin) in `src/dev`, development builds only. Two build variants (`app.config.ts`, rulings 187, 190). Tab bar: Home, Tasks, Realm, Store, Settings; Trials, Body and Soul open from floating buttons (`src/lib/path-buttons.tsx`, ruling 210). The avatar draws through a renderer interface (`src/features/avatar`: stacked PNG images, rulings 213-214; the code placeholder when art is missing; Rive after the MVP); icons through `src/lib/icons.tsx`; sound is `src/lib/sound.tsx` plus the registry in `src/features/sound`; the storyteller (settings, writer, Journal) is `src/features/storyteller`, hidden in release builds until a paid provider is chosen (ruling 289)
- `apps/server` — Hono on Cloudflare Workers (and Node locally): the storyteller's LLM proxy, storing nothing and never logging a body (rulings 274-280); sync later, storing only the event log
- `tools/narrative` — `pnpm narrative preview`: prints what would leave the phone for a week's chapter
- `assets/` — art, sound and lore, CC BY-NC 4.0 (code is MIT). What goes there and its file names: `docs/assets-plan.md`; how the art was made: `tools/art-prep/`; the Rive inputs (post-MVP): `docs/rive-contract.md`

## Commands

```sh
pnpm install
pnpm gate        # every check side by side; logs in out/gate
pnpm land        # merge the branch into main and push: only if the gate passed on this very commit
pnpm test        # Vitest in every package
pnpm typecheck
pnpm sim         # run the economy simulator
pnpm sim:ascent  # the climb through Immortal (about 25 minutes, outside pnpm sim)
pnpm sim:qi-pace # search the realm Qi multipliers (ruling 212, about 5 minutes)
pnpm narrative preview --scenario core-mid --share body   # what the storyteller would receive (or an exported log)
pnpm narrative toggles   # the privacy toggles on every scenario, offline (about a minute)
pnpm blind --scenario core-mid   # the finalists' blind test; sends only with --send, real logs only once approved (docs/llm-policies.md)
pnpm --filter @cultivation/mobile check:release   # architecture check, release bundles, web smoke test
cd apps/mobile && pnpm exec expo start             # Metro for the phone's development build (--web for the browser)
```

Always `pnpm exec`, never `npx` or `npm` (npx expo start breaks the run). Native
dependencies go in with `pnpm exec expo install`, and need a new development
build (`pnpm build:android dev --install`).

## Conventions

- TypeScript strict mode, ESM, no build step for internal packages (they export `src/index.ts`).
- Rule violations throw `RuleViolation` with a stable `code`; tests assert on the code.
- When adding a rule: add or adjust config, implement it in the engine, add a
  test, and rerun the simulator if it touches the economy.
- Commit messages: imperative subject line, body explaining why.
- Hidden tab routes: don't use `href: null` (expo-router 58 makes the route
  unreachable); give the screen `tabBarButton: () => null` and
  `tabBarItemStyle: { display: "none" }`.
- The dev web server's watcher can miss edits made by scripts: restart it with
  `--clear` before checking a change in the browser.
