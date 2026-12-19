# apps/server

A small Hono app: Cloudflare Workers when deployed, Node on your computer
(rulings 274-280, 283). Today it is the storyteller's LLM proxy:

- `GET /health` answers without a token.
- `GET /v1/provider` says which provider and model answer, and whether they
  are test-only.
- `POST /v1/chapter` takes a chapter request already filtered by the phone
  (`@cultivation/narrative`), adds the storyteller's contract and the lore
  bible, calls the LLM and returns its answer. The phone checks and saves it.

It stores nothing and logs one line per request, never a body, header or
upstream text (`src/app.test.ts` proves it). A request flagged as a real log
is refused on a test-only provider.

## Run it

```sh
pnpm --filter @cultivation/server start        # http://127.0.0.1:8787, the fake provider
LLM_PROVIDER=gemini pnpm --filter @cultivation/server start
pnpm narrative preview --scenario soul-golden --share body,soul --send http://127.0.0.1:8787
```

`.dev.vars` (ignored by git; never print or commit it) holds `SERVER_TOKEN`
and `GEMINI_API_KEY`.

## Deploy the test Worker

From this folder, with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set:

```sh
pnpm deploy:test
pnpm exec wrangler secret bulk .dev.vars       # after a secret changes
```

## Deploy the Worker for real chapters

`cultivation-chronicle` (`wrangler.real.jsonc`, ruling 301) takes real logs
only, with Grok. Its own address and token are in `.real-server.env` (ignored
by git, like `.dev.vars`): the cultivator types them into the phone's Settings.

```sh
pnpm deploy:real
```

Its secrets, `SERVER_TOKEN` and `XAI_API_KEY`, stay as set. Never send it
`.dev.vars` whole: that would give it the test server's token.

Changing the lore bible or the contract means deploying both again: they are
bundled into the Worker.
Wrangler is pinned to the last version that runs on Node 22.18.

## Later

- **Event store and sync**: one append-only log; only events, never chapter
  text, continuity records or evidence photos (ruling 262). Pulls and pushes
  after a cursor, validated by replaying through `@cultivation/rules`.
- **Server-side rolls** (part 6b), replacing the on-device roller.
