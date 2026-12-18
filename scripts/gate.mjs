// The gate (ruling 285): every check, side by side, on the code as it is.
//
//   pnpm gate          test, typecheck, lint, sim and check:release
//   pnpm land          merges the current branch into main and pushes it
//
// A gate that passes on a clean, unchanged commit leaves that commit's hash
// in .git/gate-passed; `land` refuses any other commit. Each check's full
// output is in out/gate/<check>.log. Turbo's cache is skipped: some tests
// read files it doesn't track (the lore bible), so a cached pass proves little.
import { execFileSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const stamp = join(root, git("rev-parse", "--git-dir"), "gate-passed");
const clean = () => git("status", "--porcelain") === "";

function stop(message) {
  console.error(message);
  process.exit(1);
}

const CHECKS = {
  test: "pnpm test --force",
  typecheck: "pnpm typecheck --force",
  lint: "pnpm lint",
  sim: "pnpm sim",
  "check:release": "pnpm --filter @cultivation/mobile check:release",
};

function run(name, command, logs) {
  const start = Date.now();
  return new Promise((resolve) => {
    const out = createWriteStream(join(logs, `${name.replace(":", "-")}.log`));
    const child = spawn(command, { cwd: root, shell: true, stdio: ["ignore", "pipe", "pipe"] });
    const tail = [];
    for (const stream of [child.stdout, child.stderr]) {
      stream.on("data", (d) => {
        out.write(d);
        tail.push(d);
      });
    }
    child.on("error", () => resolve(false));
    child.on("close", (code) => {
      out.end();
      console.log(`${code === 0 ? "pass" : "FAIL"}  ${name}  ${Math.round((Date.now() - start) / 1000)} s`);
      if (code !== 0) console.log(Buffer.concat(tail).toString("utf8").split("\n").slice(-40).join("\n"));
      resolve(code === 0);
    });
  });
}

async function gate() {
  rmSync(stamp, { force: true });
  const commit = git("rev-parse", "HEAD");
  const wasClean = clean();
  const logs = join(root, "out", "gate");
  mkdirSync(logs, { recursive: true });
  const results = await Promise.all(Object.entries(CHECKS).map(([name, command]) => run(name, command, logs)));
  if (results.includes(false)) stop("The gate FAILED.");
  if (!wasClean || !clean() || git("rev-parse", "HEAD") !== commit) return console.log("Every check passed, but not on a clean, unchanged commit: commit, then run the gate again before landing.");
  writeFileSync(stamp, commit);
  console.log(`The gate passed on ${commit.slice(0, 7)}.`);
}

function land() {
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  if (branch === "main" || branch === "HEAD") stop("Land from the branch to merge.");
  if (!clean()) stop("The working tree isn't clean.");
  const passed = existsSync(stamp) ? readFileSync(stamp, "utf8") : "";
  if (passed !== git("rev-parse", "HEAD")) stop(`The gate hasn't passed on ${branch} as it stands: run pnpm gate.`);
  // What was tested must be what lands: main may not have moved on underneath.
  git("fetch", "-q", "origin", "main");
  for (const ref of ["main", "origin/main"]) if (git("merge-base", ref, branch) !== git("rev-parse", ref)) stop(`${ref} has commits ${branch} doesn't: merge main into it and run the gate again.`);
  git("checkout", "-q", "main");
  git("merge", "-q", "--no-ff", branch, "-m", `Merge ${branch}`);
  git("push", "-q", "origin", "main");
  console.log(git("log", "--oneline", "-1"));
}

if (process.argv[2] === "land") land();
else await gate();
