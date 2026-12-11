import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../src/index.ts", import.meta.url));
const REGISTRY = fileURLToPath(new URL("../../../apps/www/public/r", import.meta.url));

const eris = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, ["--experimental-strip-types", CLI, ...args, "--cwd", cwd, "--skip-install"], {
    encoding: "utf8",
  });
const config = async (cwd: string) => JSON.parse(await readFile(join(cwd, "eris.json"), "utf8"));

async function project(t: TestContext) {
  const cwd = await mkdtemp(join(tmpdir(), "eris-overrides-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, "package.json"), JSON.stringify({ dependencies: { astro: "^5.0.0" } }));
  const res = eris(cwd, "init", "--registry", REGISTRY);
  assert.equal(res.status, 0, res.stderr);
  return cwd;
}

test("diff --registry compares against that registry for this run only", async (t) => {
  const cwd = await project(t);
  assert.equal(eris(cwd, "add", "kbd").status, 0);
  const preview = join(cwd, "preview");
  await mkdir(preview);
  const kbd = JSON.parse(await readFile(join(REGISTRY, "kbd.json"), "utf8"));
  kbd.files[0].content += "\n<!-- preview -->\n";
  await writeFile(join(preview, "kbd.json"), JSON.stringify(kbd));

  const res = eris(cwd, "diff", "kbd", "--registry", preview);
  assert.equal(res.status, 1, res.stdout + res.stderr);
  assert.match(res.stdout, /^\+<!-- preview -->$/m);
  assert.equal((await config(cwd)).registry, REGISTRY);
  assert.equal(eris(cwd, "diff", "kbd").status, 0);
});

test("init --css on an existing project switches the CSS file and keeps the rest", async (t) => {
  const cwd = await project(t);
  const before = await config(cwd);
  before.aliases.components = "~/ui";
  await writeFile(join(cwd, "eris.json"), JSON.stringify(before));

  assert.equal(eris(cwd, "init", "--css", "src/app.css").status, 0);
  assert.deepEqual(await config(cwd), { ...before, css: "src/app.css" });
  assert.match(await readFile(join(cwd, "src/app.css"), "utf8"), /@import "\.\/eris-theme\.css";/);
  assert.ok(existsSync(join(cwd, "src/eris-theme.css")));

  assert.equal(eris(cwd, "init").status, 0);
  assert.deepEqual(await config(cwd), { ...before, css: "src/app.css" });
});
