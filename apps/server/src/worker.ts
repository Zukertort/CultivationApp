/**
 * Cloudflare Workers: the bible is bundled in as text and hashed once per
 * isolate. A weekly chapter nearly always meets a cold isolate, so the schema
 * and the prompt run once while the Worker starts, which has its own time
 * budget, instead of inside the request's 10 ms of CPU (ruling 279).
 */
import raw from "../../../assets/lore/lore-bible.md";
import { createApp, type Env } from "./app.js";
import { loadBible, type Bible } from "./bible.js";
import { warmUp } from "./warm.js";

warmUp(raw);

let loaded: Promise<Bible> | undefined;
const app = createApp({ bible: () => (loaded ??= loadBible(raw)) });

export default { fetch: (request: Request, env: Env) => app.fetch(request, env) };
