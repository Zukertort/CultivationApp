// Architecture check, run first by check:release:
//
// 1. No runtime import cycles (madge) in the app, the packages and the
//    simulator. Type-only imports are skipped: they are erased at compile
//    time, so they can't cause an initialization-order bug (the rules
//    domains import the CultivatorState type from the engine that calls them).
// 2. Dependencies point one way: schema <- rules <- (narrative, scenarios) <- (app, server, tools).
//    Tests may also use the scenarios.
// 3. In the app, features don't import each other's internals (only another
//    feature's index), src/lib imports no feature and no dev code, and only
//    src/dev and the root layout's __DEV__ require reach src/dev.
//
//   node scripts/check-architecture.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import madge from "madge";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(app, "..", "..");
const problems = [];

const skipTypes = { skipTypeImports: true };
const TARGETS = [
  { name: "app", dir: join(app, "src"), ext: ["ts", "tsx"], tsConfig: join(app, "tsconfig.json") },
  { name: "schema", dir: join(root, "packages", "schema", "src"), ext: ["ts"] },
  { name: "rules", dir: join(root, "packages", "rules", "src"), ext: ["ts"] },
  { name: "narrative", dir: join(root, "packages", "narrative", "src"), ext: ["ts"] },
  { name: "scenarios", dir: join(root, "packages", "scenarios", "src"), ext: ["ts"] },
  { name: "server", dir: join(root, "apps", "server", "src"), ext: ["ts"] },
  { name: "narrative-tools", dir: join(root, "tools", "narrative", "src"), ext: ["ts"] },
  { name: "sim", dir: join(root, "tools", "sim", "src"), ext: ["ts"] },
];

for (const t of TARGETS) {
  const res = await madge(t.dir, {
    fileExtensions: t.ext,
    tsConfig: t.tsConfig,
    detectiveOptions: { ts: skipTypes, tsx: skipTypes, es6: skipTypes },
  });
  for (const cycle of res.circular()) problems.push(`${t.name}: import cycle ${cycle.join(" > ")}`);
}

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|mjs)$/.test(f) ? [p] : [];
  });
}

/** Every module specifier a file imports, requires or re-exports (type-only imports included: direction applies to types too). */
function specifiers(file) {
  const text = readFileSync(file, "utf8");
  const out = [];
  for (const m of text.matchAll(/(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|require\(\s*["']([^"']+)["']\s*\)|import\(\s*["']([^"']+)["']\s*\)/g)) {
    out.push(m[1] ?? m[2] ?? m[3]);
  }
  return out;
}

// 2. Package direction.
const ALLOWED = {
  schema: [],
  rules: ["@cultivation/schema"],
  narrative: ["@cultivation/schema", "@cultivation/rules"],
  scenarios: ["@cultivation/schema", "@cultivation/rules"],
  server: ["@cultivation/schema", "@cultivation/rules", "@cultivation/scenarios", "@cultivation/narrative"],
  "narrative-tools": ["@cultivation/schema", "@cultivation/rules", "@cultivation/scenarios", "@cultivation/narrative"],
  sim: ["@cultivation/schema", "@cultivation/rules", "@cultivation/scenarios"],
};
for (const t of TARGETS.filter((x) => x.name in ALLOWED)) {
  for (const f of files(t.dir)) {
    const testing = /\.test(-support)?\.ts$/.test(f);
    for (const s of specifiers(f)) {
      if (testing && s === "@cultivation/scenarios") continue;
      if (s.startsWith("@cultivation/") && !ALLOWED[t.name].includes(s)) problems.push(`${t.name}: ${relative(root, f)} imports ${s}`);
    }
  }
}

// 3. App boundaries.
const src = join(app, "src");
const area = (abs) => {
  const parts = relative(src, abs).split(sep);
  return parts[0] === "features" ? `features/${parts[1]}` : parts[0];
};
for (const f of files(src)) {
  const from = area(f);
  for (const s of specifiers(f)) {
    if (!s.startsWith(".")) continue;
    const target = resolve(dirname(f), s);
    const to = area(target);
    const rel = relative(src, target).split(sep);
    const where = `${relative(app, f)} imports ${s}`;
    if (from === "lib" && (to.startsWith("features/") || to === "dev" || to === "app")) problems.push(`lib must not import ${to}: ${where}`);
    if (to === "dev" && from !== "dev" && relative(src, f) !== join("app", "_layout.tsx")) problems.push(`only src/dev and the root layout may reach src/dev: ${where}`);
    if (from !== to && to.startsWith("features/") && !(rel.length === 2 || (rel.length === 3 && /^index(\.tsx?)?$/.test(rel[2]))))
      problems.push(`import another feature through its index: ${where}`);
  }
}

if (problems.length > 0) {
  console.error(`Architecture check failed (${problems.length}):\n${problems.map((p) => `  ${p}`).join("\n")}`);
  process.exit(1);
}
console.log("architecture: no import cycles, dependencies point one way, feature boundaries hold");
