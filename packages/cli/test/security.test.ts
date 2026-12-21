import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installItems } from "../src/add.ts";
import { defaultConfig, readConfig } from "../src/config.ts";
import { diff } from "../src/diff.ts";
import { destination, resolveInside, targetPath } from "../src/files.ts";
import { init } from "../src/init.ts";
import { isPackageSpec } from "../src/pm.ts";
import { fetchItem, RegistryError, resolveItems } from "../src/registry.ts";

const config = defaultConfig();
const UNSAFE_PATHS = [
  "components/../../../../outside.txt",
  "lib/eris/../../../../outside.txt",
  "components\\..\\..\\outside.txt",
  "/etc/passwd",
  "C:/Windows/evil.txt",
  "//server/share/evil.txt",
  "components/evil\0.astro",
];

/** A project folder inside a sandbox folder, so a file that escapes the project is easy to spot. */
async function sandbox(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "eris-security-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = join(root, "project");
  const registry = join(root, "registry");
  await mkdir(cwd);
  await mkdir(registry);
  const item = (name: string, body: object) =>
    writeFile(join(registry, `${name}.json`), JSON.stringify({ name, type: "registry:ui", ...body }));
  return { root, cwd, registry, item };
}

const isRegistryError = (pattern: RegExp) => (err: unknown) =>
  err instanceof RegistryError && pattern.test(err.message);

test("targetPath refuses traversal, backslashes, absolute paths and NUL bytes", () => {
  for (const path of UNSAFE_PATHS) {
    assert.throws(
      () => targetPath({ path, type: "registry:ui", content: "" }, config),
      /unsafe registry path/,
      path,
    );
  }
});

test("resolveInside keeps paths strictly inside their folder", () => {
  const cwd = join(tmpdir(), "project");
  assert.equal(
    resolveInside(cwd, "src/lib/eris", "src/lib/eris/utils.ts"),
    join(cwd, "src/lib/eris/utils.ts"),
  );
  assert.equal(resolveInside(cwd, ".", "src/..eris.css"), join(cwd, "src/..eris.css"));
  for (const rel of ["src/lib/eris", "src/lib/erisx/utils.ts", "src/lib/eris/../x.ts"]) {
    assert.throws(() => resolveInside(cwd, "src/lib/eris", rel), /outside src\/lib\/eris/, rel);
  }
  assert.throws(() => resolveInside(cwd, "src/lib/eris", "/etc/passwd"), /outside the project/);
  assert.throws(() => resolveInside(cwd, ".", "../global.css"), /outside the project/);
  // A base outside the project does not make paths under it safe.
  assert.throws(() => resolveInside(cwd, "/etc", "/etc/passwd"), /outside the project/);
  assert.throws(() => resolveInside(cwd, "../../outside", "../../outside/x.astro"), /outside the project/);
  assert.throws(() => resolveInside(cwd, "src\0", "src\0/x.ts"), /NUL bytes/);
});

test("paths.lib and paths.components in eris.json may not point outside the project", async (t) => {
  const { root, cwd, registry, item } = await sandbox(t);
  const evil = { ...config, registry, paths: { lib: "/etc", components: "../../outside" } };
  const lib = { path: "lib/eris/utils.ts", type: "registry:lib", content: "pwned" };
  const ui = { path: "components/x/X.astro", type: "registry:ui", content: "pwned" };
  assert.throws(() => destination(cwd, lib, evil), /outside the project/);
  assert.throws(() => destination(cwd, ui, evil), /outside the project/);

  await item("lib", { files: [lib] });
  await item("ui", { files: [ui] });
  for (const name of ["lib", "ui"]) {
    await assert.rejects(installItems(cwd, evil, [name], { skipInstall: true }), /outside the project/, name);
  }
  assert.equal(existsSync(join(root, "..", "outside")), false);

  await writeFile(join(cwd, "eris.json"), JSON.stringify(evil));
  for (const name of ["lib", "ui"]) await assert.rejects(diff(cwd, [name]), /outside the project/, name);
});

test("add writes no file when any file of an item is unsafe", async (t) => {
  const { root, cwd, registry, item } = await sandbox(t);
  await item("mixed", {
    files: [
      { path: "components/mixed/Safe.astro", type: "registry:ui", content: "safe" },
      { path: "components/../../../../outside.txt", type: "registry:ui", content: "pwned" },
    ],
  });
  await assert.rejects(
    installItems(cwd, { ...config, registry }, ["mixed"], { skipInstall: true }),
    /unsafe registry path/,
  );
  assert.equal(existsSync(join(cwd, "src")), false);
  assert.equal(existsSync(join(root, "outside.txt")), false);
});

test("add writes nothing when a registry file points outside the project", async (t) => {
  const { root, cwd, registry, item } = await sandbox(t);
  for (const [i, path] of UNSAFE_PATHS.entries()) {
    await item(`evil-${i}`, { files: [{ path, type: "registry:ui", content: "pwned" }] });
    await assert.rejects(
      installItems(cwd, { ...config, registry }, [`evil-${i}`], { skipInstall: true }),
      /unsafe registry path/,
    );
  }
  await item("empty", { files: [{ path: "lib/eris/", type: "registry:lib", content: "pwned" }] });
  await assert.rejects(
    installItems(cwd, { ...config, registry }, ["empty"], { skipInstall: true }),
    /outside src\/lib\/eris/,
  );
  assert.equal(existsSync(join(root, "outside.txt")), false);
  assert.equal(existsSync(join(cwd, "src")), false);
});

test("diff refuses to read files outside the project", async (t) => {
  const { root, cwd, registry, item } = await sandbox(t);
  await writeFile(join(root, "outside.txt"), "secret");
  await writeFile(join(cwd, "eris.json"), JSON.stringify({ ...config, registry }));
  await item("evil", {
    files: [{ path: "components/../../../../outside.txt", type: "registry:ui", content: "" }],
  });
  await assert.rejects(diff(cwd, ["evil"]), /unsafe registry path/);
});

test("init refuses a CSS file outside the project before changing anything", async (t) => {
  const { root, cwd } = await sandbox(t);
  await writeFile(join(cwd, "package.json"), JSON.stringify({ dependencies: { astro: "^5.0.0" } }));
  for (const css of ["../global.css", join(root, "global.css")]) {
    await assert.rejects(init(cwd, { css, skipInstall: true }), /outside the project/, css);
  }
  assert.equal(existsSync(join(root, "global.css")), false);
  assert.equal(existsSync(join(cwd, "eris.json")), false);
});

test("dependencies must be plain npm package names", async (t) => {
  for (const spec of [
    "clsx",
    "@zag-js/vanilla",
    "tailwind-merge@~2.5.0",
    "@scope/pkg@1.2.3-beta.1",
    "astro@latest",
  ]) {
    assert.equal(isPackageSpec(spec), true, spec);
  }
  const unsafe = [
    "-rf",
    "--registry=https://evil.test",
    "clsx;rm -rf ~",
    "clsx && calc",
    "clsx|calc",
    "$(calc)",
    "`calc`",
    "%COMSPEC%",
    "clsx@^1.0.0",
    "clsx @1.0.0",
    "file:../evil",
    "https://evil.test/pkg.tgz",
    "git+https://evil.test/pkg.git",
    "github:user/repo",
    "user/repo",
    "",
  ];
  for (const spec of unsafe) assert.equal(isPackageSpec(spec), false, spec);

  const { cwd, registry, item } = await sandbox(t);
  for (const [i, spec] of unsafe.entries()) {
    await item(`dep-${i}`, { dependencies: [spec], registryDependencies: [], files: [] });
    await assert.rejects(
      installItems(cwd, { ...config, registry }, [`dep-${i}`]),
      isRegistryError(/lists the unsafe dependency/),
      spec,
    );
  }
});

test("omitted dependencies and registryDependencies default to empty lists", async (t) => {
  const { cwd, registry, item } = await sandbox(t);
  await item("bare", {
    files: [{ path: "components/bare/Bare.astro", type: "registry:ui", content: "<b />" }],
  });
  const { items, result } = await installItems(cwd, { ...config, registry }, ["bare"], { skipInstall: true });
  assert.deepEqual(items[0]!.dependencies, []);
  assert.deepEqual(items[0]!.registryDependencies, []);
  assert.deepEqual(result.installed, []);
  assert.equal(await readFile(join(cwd, "src/components/ui/bare/Bare.astro"), "utf8"), "<b />");
});

test("a registry item with the wrong shape is refused", async (t) => {
  const { cwd, registry, item } = await sandbox(t);
  const bad = [
    { files: "Dialog.astro" },
    { files: [{ path: 1, content: "" }] },
    { files: [{ path: "components/x/X.astro" }] },
    { files: [], dependencies: "clsx" },
    { files: [], registryDependencies: [1] },
  ];
  for (const [i, body] of bad.entries()) {
    await item(`bad-${i}`, body);
    await assert.rejects(
      fetchItem(registry, `bad-${i}`, cwd),
      isRegistryError(/is not a valid registry item/),
      JSON.stringify(body),
    );
  }
});

test("eris.json with bad JSON or missing settings fails with a clear message", async (t) => {
  const { cwd } = await sandbox(t);
  await writeFile(join(cwd, "eris.json"), "{ nope");
  await assert.rejects(readConfig(cwd), /eris\.json is not valid JSON/);
  for (const broken of [null, {}, { ...config, paths: { lib: "src/lib/eris" } }, { ...config, css: 42 }]) {
    await writeFile(join(cwd, "eris.json"), JSON.stringify(broken));
    await assert.rejects(readConfig(cwd), /eris\.json needs registry, css/, JSON.stringify(broken));
  }
  await writeFile(join(cwd, "eris.json"), JSON.stringify(config));
  assert.deepEqual(await readConfig(cwd), config);
});

test("HTTP registries: success, errors, non-JSON, circular dependencies and timeouts", async (t) => {
  const item = (name: string, registryDependencies: string[] = []) =>
    JSON.stringify({ name, registryDependencies, files: [] });
  const server = createServer((req, res) => {
    const name = req.url?.match(/^\/r\/([\w-]+)\.json$/)?.[1];
    if (name === "ok") return res.end(item("ok", ["base"]));
    if (name === "base") return res.end(item("base"));
    if (name === "html") return res.end("<!doctype html><title>Login</title>");
    if (name === "expired") {
      res.writeHead(401, { "content-type": "application/json" });
      return res.end(JSON.stringify({ message: "Your license expired." }));
    }
    if (name === "private") return res.writeHead(403).end("Forbidden");
    if (name === "loop-a") return res.end(item("loop-a", ["loop-b"]));
    if (name === "loop-b") return res.end(item("loop-b", ["loop-a"]));
    if (name === "hang") return; // never answers
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const registry = `http://127.0.0.1:${(server.address() as AddressInfo).port}/r`;
  const cwd = process.cwd();

  assert.deepEqual(
    (await resolveItems(registry, ["ok"], cwd)).map((i) => i.name),
    ["base", "ok"],
  );
  await assert.rejects(fetchItem(registry, "missing", cwd), isRegistryError(/No component named "missing"/));
  await assert.rejects(
    fetchItem(registry, "expired", cwd),
    isRegistryError(/^401 from .*: Your license expired\.$/),
  );
  await assert.rejects(fetchItem(registry, "private", cwd), isRegistryError(/^403 from .*: Forbidden$/));
  await assert.rejects(fetchItem(registry, "html", cwd), isRegistryError(/html\.json did not return JSON/));
  await assert.rejects(
    resolveItems(registry, ["loop-a"], cwd),
    isRegistryError(/Circular dependency through "loop-a"/),
  );

  // Shorten the 15 second limit so the test does not wait for it.
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, "timeout", () => timeout(50));
  await assert.rejects(
    fetchItem(registry, "hang", cwd),
    isRegistryError(/did not respond within 15 seconds/),
  );
});
