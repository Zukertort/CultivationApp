# CLAUDE.md

Guidance for Claude Code working in this repository.

## What this is

A xianxia-themed life gamification app (a deeper Habitica). The source of
truth for the game design is docs/design.md: the design checklist, the New
to-dos, the Roadmap, and the "Rulings" section of settled decisions. Apply
rulings without asking again, and add new rulings there.

Where code and a ruling disagree, the ruling wins: fix the code. Where code and the rest of docs/design.md disagree, ask before changing either.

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
- `packages/scenarios` — persona habits and the dev scenarios, shared by the simulator and the app's dev build
- `tools/sim` — economy simulator (writes CSV to `tools/sim/out/`, gitignored)
- `apps/mobile` — Expo app: routes in `src/app`, feature code in `src/features/<feature>`, shared code in `src/lib`, dev-only code (scenario loader, admin) in `src/dev`, development builds only. Two build variants (`app.config.ts`, rulings 187, 190). Tab bar: Home, Tasks, Realm, Store, Settings; Trials, Body and Soul open from floating buttons (`src/lib/path-buttons.tsx`, ruling 210). The avatar draws through a renderer interface (`src/features/avatar`, placeholder today, Rive later); sound is `src/lib/sound.tsx` plus the registry in `src/features/sound`
- `apps/server` — Hono on Cloud Run + Postgres (not started)
- `assets/` — art, sound and lore, CC BY-NC 4.0 (code is MIT). What goes there and its file names: `docs/assets-plan.md`; the Rive inputs: `docs/rive-contract.md`

## Commands

```sh
pnpm install
pnpm test        # Vitest in every package
pnpm typecheck
pnpm sim         # run the economy simulator
pnpm sim:ascent  # the climb through Immortal (about 25 minutes, outside pnpm sim)
pnpm sim:qi-pace # search the realm Qi multipliers (ruling 212, about 5 minutes)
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
