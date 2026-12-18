/** Cloudflare Workers: the bible is bundled in as text and hashed once per isolate. */
import raw from "../../../assets/lore/lore-bible.md";
import { createApp, type Env } from "./app.js";
import { loadBible, type Bible } from "./bible.js";

let loaded: Promise<Bible> | undefined;
const app = createApp({ bible: () => (loaded ??= loadBible(raw)) });

export default { fetch: (request: Request, env: Env) => app.fetch(request, env) };
