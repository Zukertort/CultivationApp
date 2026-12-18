# apps/server

Small Hono API. Not scaffolded yet (Roadmap part 6a).

Hosting (ruling 274): a free serverless tier for one user (Hono runs on,
e.g., Cloudflare Workers); a cheap cloud server later.

Responsibilities, and nothing more:

- **Event store** (sync, later): one append-only event log; every event
  carries a user ID. It stores only the event log: never chapter text,
  continuity records or evidence photos (ruling 262).
- **Sync**: push and pull new events after a cursor. Events are immutable, so
  sync never has conflicts.
- **Validation**: replays the user's log through `@cultivation/rules` and
  rejects events that break a rule.
- **Server-side rolls** (part 6b): every roll the temporary on-device roller
  makes today, stored in the event.
- **LLM proxy**: the provider interface behind a config switch (ruling 273),
  so no API key is ever in the app. It passes chapter requests through and
  stores nothing of them.
