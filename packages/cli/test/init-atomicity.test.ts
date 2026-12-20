import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installItems } from "../src/add.ts";
import { defaultConfig } from "../src/config.ts";
import { init } from "../src/init.ts";

const config = defaultConfig();

async function sandbox(t: TestContext, dependencies: Record<string, string> = {}) {
  const root = await mkdtemp(join(tmpdir(), "eris-atomic-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = join(root, "project");
  const registry = join(root, "registry");
  await mkdir(cwd);
  await mkdir(registry);
  await writeFile(join(cwd, "package.json"), JSON.stringify({ dependencies }));
  const item = (name: string, body: object) =>
    writeFile(join(registry, `${name}.json`), JSON.stringify({ name, type: "registry:ui", files: [], ...body }));
  return { root, cwd, registry, item };
}

test("init leaves global.css, tsconfig.json and eris.json alone when eris-core cannot be fetched", async (t) => {
  const { root, cwd, registry, item } = await sandbox(t, {
    astro: "^5.0.0",
    tailwindcss: "^4.0.0",
    "@tailwindcss/vite": "^4.0.0",
  });
  const css = '@import "tailwindcss";\n';
  const tsconfig = '{ "extends": "astro/tsconfigs/strict" }\n';
  await mkdir(join(cwd, "src/styles"), { recursive: true });
  await writeFile(join(cwd, config.css), css);
  await writeFile(join(cwd, "tsconfig.json"), tsconfig);
  await item("eris-core", { files: "theme.css" });

  for (const bad of [join(root, "missing"), registry]) {
    await assert.rejects(init(cwd, { registry: bad, skipInstall: true }), /eris-core/, bad);
    assert.equal(await readFile(join(cwd, config.css), "utf8"), css);
    assert.equal(await readFile(join(cwd, "tsconfig.json"), "utf8"), tsconfig);
    assert.equal(existsSync(join(cwd, "eris.json")), false);
    assert.equal(existsSync(join(cwd, "src/styles/eris-theme.css")), false);
  }
});

test("installItems reports nothing installed when skipInstall is set", async (t) => {
  const { cwd, registry, item } = await sandbox(t);
  await item("needs-clsx", { dependencies: ["clsx@2.1.1"] });
  const { result } = await installItems(cwd, { ...config, registry }, ["needs-clsx"], { skipInstall: true });
  assert.deepEqual(result.installed, []);
});

test("installItems treats a versioned dependency as installed when package.json has its name", async (t) => {
  const { cwd, registry, item } = await sandbox(t, { "@zag-js/dialog": "^1.47.0", clsx: "^2.0.0" });
  await item("dialog", { dependencies: ["@zag-js/dialog@1.47.0", "clsx@2.1.1"] });
  // An empty PATH makes any package manager call fail instead of installing for real.
  const path = process.env.PATH;
  process.env.PATH = "";
  t.after(() => {
    process.env.PATH = path;
  });
  const { result } = await installItems(cwd, { ...config, registry }, ["dialog"]);
  assert.deepEqual(result.installed, []);
});
