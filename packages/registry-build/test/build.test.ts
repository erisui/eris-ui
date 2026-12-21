import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import type { RegistryMeta } from "../../components/src/lib/eris/meta.ts";
import { buildItem, itemImports, npmImports } from "../src/build.ts";

async function sandbox(t: TestContext, files: Record<string, string>) {
  const dir = await mkdtemp(join(tmpdir(), "eris-registry-build-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, content, "utf8");
  }
  return dir;
}

function meta(overrides: Partial<RegistryMeta> & Pick<RegistryMeta, "name" | "files">): RegistryMeta {
  return {
    type: "registry:ui",
    title: overrides.name,
    description: `${overrides.name} component`,
    status: "stable",
    ...overrides,
  };
}

test("npmImports ignores astro built-ins, relative imports, and @/ aliases", () => {
  const source = `
    import type { HTMLAttributes } from "astro/types";
    import { ClientRouter } from "astro:transitions";
    import astro from "astro";
    import { helper } from "./local";
    import { shared } from "../shared/util";
    import { cn } from "@/lib/eris/utils";
  `;
  assert.deepEqual(npmImports(source), []);
});

test("npmImports detects astro-* packages, scoped packages, and bare packages", () => {
  const source = `
    import { Icon } from "astro-icon/components";
    import { SEO } from "astro-seo";
    import * as dialog from "@zag-js/dialog";
    import { normalizeProps } from "@zag-js/core/utils";
    import { clsx } from "clsx";
    import "side-effect-pkg/sub";
    export { twMerge } from "tailwind-merge";
  `;
  assert.deepEqual(npmImports(source), [
    "astro-icon",
    "astro-seo",
    "@zag-js/dialog",
    "@zag-js/core",
    "clsx",
    "side-effect-pkg",
    "tailwind-merge",
  ]);
});

test("itemImports resolves POSIX cross-component imports and ignores own dir", () => {
  const source = `
    import { buttonVariants } from "../button/variants";
    import { iconProps } from "../icon/props";
    import { selfHelper } from "../dialog/helper";
    import { local } from "./part";
  `;
  assert.deepEqual(itemImports(source, "components/dialog"), ["button", "icon"]);
  assert.deepEqual(itemImports('import { sub } from "../helper";', "components/dialog/sub"), []);
});

test("buildItem succeeds for a valid item with declared deps and files", async (t) => {
  const srcDir = await sandbox(t, {
    "components/dialog/Dialog.astro": `---
import { cn } from "@/lib/eris/utils";
import { buttonVariants } from "../button/variants";
import { Icon } from "astro-icon/components";
import * as dialog from "@zag-js/dialog";
---
<div class={cn(buttonVariants())}><Icon name="x" /></div>
`,
    "components/dialog/dialog.css": `.dialog { color: inherit; }`,
    "lib/eris/utils.ts": `export const cn = (...args: string[]) => args.join(" ");`,
  });

  const erisCore = meta({ name: "eris-core", type: "registry:lib", files: ["lib/eris/utils.ts"] });
  const button = meta({ name: "button", files: [] });
  const dialogMeta = meta({
    name: "dialog",
    dependencies: ["astro-icon", "@zag-js/dialog"],
    registryDependencies: ["eris-core", "button"],
    files: ["components/dialog/Dialog.astro", "components/dialog/dialog.css", "lib/eris/utils.ts"],
  });
  const all = new Map([
    [erisCore.name, erisCore],
    [button.name, button],
    [dialogMeta.name, dialogMeta],
  ]);

  const item = await buildItem(dialogMeta, all, srcDir);
  assert.equal(item.name, "dialog");
  assert.deepEqual(item.dependencies, ["astro-icon", "@zag-js/dialog"]);
  assert.deepEqual(item.registryDependencies, ["eris-core", "button"]);
  assert.deepEqual(
    item.files.map((f) => ({ path: f.path, type: f.type })),
    [
      { path: "components/dialog/Dialog.astro", type: "registry:ui" },
      { path: "components/dialog/dialog.css", type: "registry:style" },
      { path: "lib/eris/utils.ts", type: "registry:lib" },
    ],
  );
});

test("buildItem reports missing files", async (t) => {
  const srcDir = await sandbox(t, {});
  const itemMeta = meta({ name: "ghost", files: ["components/ghost/Ghost.astro"] });
  await assert.rejects(
    buildItem(itemMeta, new Map([[itemMeta.name, itemMeta]]), srcDir),
    /missing file components\/ghost\/Ghost\.astro/,
  );
});

test("buildItem reports undeclared npm dependencies including astro-* packages", async (t) => {
  const srcDir = await sandbox(t, {
    "components/badge/Badge.astro": `---
import { Icon } from "astro-icon/components";
import { clsx } from "clsx";
---
`,
  });
  const itemMeta = meta({ name: "badge", files: ["components/badge/Badge.astro"] });
  await assert.rejects(
    buildItem(itemMeta, new Map([[itemMeta.name, itemMeta]]), srcDir),
    /imports "astro-icon" but dependencies does not list it[\s\S]*imports "clsx" but dependencies does not list it/,
  );
});

test("buildItem reports undeclared registry dependencies", async (t) => {
  const srcDir = await sandbox(t, {
    "components/dialog/Dialog.astro": `import { buttonVariants } from "../button/variants";\n`,
  });
  const button = meta({ name: "button", files: [] });
  const dialogMeta = meta({ name: "dialog", files: ["components/dialog/Dialog.astro"] });
  await assert.rejects(
    buildItem(
      dialogMeta,
      new Map([
        [button.name, button],
        [dialogMeta.name, dialogMeta],
      ]),
      srcDir,
    ),
    /imports from "button" but registryDependencies does not list it/,
  );
});

test("buildItem reports @/lib/eris usage without eris-core dependency", async (t) => {
  const srcDir = await sandbox(t, {
    "components/card/Card.astro": `import { cn } from "@/lib/eris/utils";\n`,
  });
  const card = meta({ name: "card", files: ["components/card/Card.astro"] });
  await assert.rejects(
    buildItem(card, new Map([[card.name, card]]), srcDir),
    /uses @\/lib\/eris but registryDependencies does not list eris-core/,
  );
});

test("buildItem reports unknown registryDependencies", async (t) => {
  const srcDir = await sandbox(t, {
    "components/alert/Alert.astro": `export const ok = true;\n`,
  });
  const alert = meta({
    name: "alert",
    registryDependencies: ["nonexistent"],
    files: ["components/alert/Alert.astro"],
  });
  await assert.rejects(
    buildItem(alert, new Map([[alert.name, alert]]), srcDir),
    /registryDependencies lists unknown item "nonexistent"/,
  );
});
