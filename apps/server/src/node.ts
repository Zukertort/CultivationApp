/** The local server: `pnpm --filter @cultivation/server start`, on this computer only. */
import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createApp, type Env } from "./app.js";
import { loadBible } from "./bible.js";

const bible = loadBible(readFileSync(new URL("../../../assets/lore/lore-bible.md", import.meta.url), "utf8"));
const app = createApp({ bible: () => bible });
const { SERVER_TOKEN, GEMINI_API_KEY, LLM_PROVIDER = "fake", LLM_MODEL } = process.env;
const env: Env = { LLM_PROVIDER, ...(SERVER_TOKEN ? { SERVER_TOKEN } : {}), ...(GEMINI_API_KEY ? { GEMINI_API_KEY } : {}), ...(LLM_MODEL ? { LLM_MODEL } : {}) };
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: (r) => app.fetch(r, env), port, hostname: "127.0.0.1" }, () => console.log(`cultivation server on http://127.0.0.1:${port} (provider: ${LLM_PROVIDER})`));
