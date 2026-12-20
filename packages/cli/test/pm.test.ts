import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { childEnv, detectPackageManager, type PackageManager } from "../src/pm.ts";

const roots: string[] = [];
after(() => Promise.all(roots.map((root) => rm(root, { recursive: true, force: true }))));

/** A workspace root holding `files`, and the path of a package nested two levels inside it. */
async function monorepo(
  files: Record<string, string>,
  app: Record<string, string> = { "package.json": "{}" },
) {
  const root = await mkdtemp(join(tmpdir(), "eris-pm-"));
  roots.push(root);
  const dir = join(root, "packages", "app");
  await mkdir(dir, { recursive: true });
  for (const [name, content] of Object.entries(files)) await writeFile(join(root, name), content);
  for (const [name, content] of Object.entries(app)) await writeFile(join(dir, name), content);
  return dir;
}

// Tests run under `pnpm test`, which names pnpm here: an agent naming another manager proves
// the files decided.
function agentOtherThan(pm: PackageManager) {
  process.env.npm_config_user_agent =
    pm === "pnpm" ? "yarn/4.6.0 npm/? node/v22.12.0" : "pnpm/10.34.9 npm/? node/v22.12.0";
}

const lockfiles: [string, PackageManager][] = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["package-lock.json", "npm"],
];
for (const [lockfile, pm] of lockfiles) {
  test(`detects ${pm} from a ${lockfile} at the monorepo root`, async () => {
    const app = await monorepo({ [lockfile]: "" });
    agentOtherThan(pm);
    assert.equal(detectPackageManager(app), pm);
  });
}

test("detects the packageManager field locally and in an ancestor package.json", async () => {
  agentOtherThan("npm");
  assert.equal(
    detectPackageManager(await monorepo({}, { "package.json": '{"packageManager":"npm@11.2.0"}' })),
    "npm",
  );
  assert.equal(
    detectPackageManager(await monorepo({ "package.json": '{"packageManager":"bun@1.2.5"}' })),
    "bun",
  );
  agentOtherThan("yarn");
  assert.equal(
    detectPackageManager(await monorepo({ "package.json": '{"packageManager":"yarn@4.6.0+sha512.abc"}' })),
    "yarn",
  );
});

test("the closest directory wins over its ancestors", async () => {
  agentOtherThan("yarn");
  const app = await monorepo({ "pnpm-lock.yaml": "" }, { "package.json": '{"packageManager":"yarn@4.6.0"}' });
  assert.equal(detectPackageManager(app), "yarn");
  assert.equal(detectPackageManager(await monorepo({ "pnpm-lock.yaml": "" }, { "yarn.lock": "" })), "yarn");
});

test("falls back to the user agent, then npm, past unknown managers and broken package.json", async () => {
  const app = await monorepo(
    { "package.json": '{"packageManager":"deno@2.1.0"}' },
    { "package.json": "not json" },
  );
  process.env.npm_config_user_agent = "bun/1.2.5 npm/? node/v22.12.0";
  assert.equal(detectPackageManager(app), "bun");
  delete process.env.npm_config_user_agent;
  assert.equal(detectPackageManager(app), "npm");
});

test("drops quoted and escaped Plug'n'Play paths with spaces from NODE_OPTIONS", () => {
  const strip = (options: string) => childEnv({ NODE_OPTIONS: options }).NODE_OPTIONS;
  // Yarn quotes a path with spaces as JSON.
  assert.equal(strip(`--require ${JSON.stringify("C:\\Users\\Jane Doe\\dlx\\.pnp.cjs")}`), undefined);
  assert.equal(strip(String.raw`--require "C:\Users\Jane Doe\dlx\.pnp.cjs" --inspect`), "--inspect");
  assert.equal(strip(`--require '/Users/Jane Doe/.pnp.cjs' --inspect`), "--inspect");
  assert.equal(strip(`--require="/Users/Jane Doe/.pnp.cjs"`), undefined);
  assert.equal(strip(`-r='/Users/Jane Doe/.pnp.cjs' --inspect`), "--inspect");
  assert.equal(strip(String.raw`--experimental-loader /Users/Jane\ Doe/.pnp.loader.mjs`), undefined);
  assert.equal(
    strip(`--experimental-loader "file:///Users/Jane Doe/.pnp.loader.mjs" --inspect`),
    "--inspect",
  );
  assert.equal(strip(`--loader='/Users/Jane Doe/.pnp.loader.mjs' --inspect`), "--inspect");
});

test("keeps unrelated quoted NODE_OPTIONS exactly as written", () => {
  assert.equal(
    childEnv({
      NODE_OPTIONS: `--title "my app" --require "/Users/Jane Doe/.pnp.cjs" --max-old-space-size=4096 --require '/Users/Jane Doe/setup.cjs' --conditions=a\\ b --experimental-loader "/Users/Jane Doe/.pnp.loader.mjs"`,
    }).NODE_OPTIONS,
    `--title "my app" --max-old-space-size=4096 --require '/Users/Jane Doe/setup.cjs' --conditions=a\\ b`,
  );
});
