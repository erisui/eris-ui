import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { installItems } from "../src/add.ts";
import { defaultConfig } from "../src/config.ts";
import { addThemeImport, rewrite, targetPath } from "../src/files.ts";
import { resolveItems } from "../src/registry.ts";
import { childEnv } from "../src/pm.ts";

const config = defaultConfig();
const REGISTRY = fileURLToPath(new URL("../../../apps/www/public/r", import.meta.url));

test("maps registry paths into the project", () => {
  assert.equal(
    targetPath({ path: "lib/eris/mount.ts", type: "registry:lib", content: "" }, config),
    "src/lib/eris/mount.ts",
  );
  assert.equal(
    targetPath({ path: "components/dialog/Dialog.astro", type: "registry:ui", content: "" }, config),
    "src/components/ui/dialog/Dialog.astro",
  );
  assert.equal(
    targetPath({ path: "styles/theme.css", type: "registry:style", content: "" }, config),
    "src/styles/eris-theme.css",
  );
});

test("rewrites the lib alias and leaves other imports alone", () => {
  const custom = { ...config, aliases: { ...config.aliases, lib: "~/eris" } };
  const src = `import { cn } from "@/lib/eris/utils";\nimport x from "@/lib/erisx";\nimport y from "../button/variants";`;
  assert.equal(
    rewrite(src, custom),
    `import { cn } from "~/eris/utils";\nimport x from "@/lib/erisx";\nimport y from "../button/variants";`,
  );
});

test("imports the theme right after Tailwind, once", () => {
  const out = addThemeImport('@import "tailwindcss";\n\nbody { color: red; }\n')!;
  assert.equal(out, '@import "tailwindcss";\n@import "./eris-theme.css";\n\nbody { color: red; }\n');
  assert.equal(addThemeImport(out), null);
  assert.ok(addThemeImport("body {}\n")!.startsWith('@import "tailwindcss";\n@import "./eris-theme.css";'));
});

test("ignores commented imports and inserts the theme before rules on the same line", () => {
  const css = '/* @import "./eris-theme.css"; */\n  @import "tailwindcss";body { color: red; }';
  const out = addThemeImport(css);
  assert.equal(
    out,
    '/* @import "./eris-theme.css"; */\n  @import "tailwindcss";\n@import "./eris-theme.css";body { color: red; }',
  );
  assert.equal(addThemeImport(out), null);
});

test("recognises URL imports without duplicating Tailwind or the theme", () => {
  const css = '@import url("tailwindcss") layer(base);\n';
  assert.equal(addThemeImport(css), css + '@import "./eris-theme.css";\n');
  assert.equal(addThemeImport(css + '@import url("./eris-theme.css?v=1");'), null);
});

test("repairs a theme import that an earlier init placed after a style rule", () => {
  const css = '@import "tailwindcss";body {color:red;}\n@import "./eris-theme.css";\n';
  const out = addThemeImport(css);
  assert.equal(out, '@import "tailwindcss";\n@import "./eris-theme.css";body {color:red;}\n');
  assert.equal(addThemeImport(out), null);
});

test("resolves dependencies first, each once", async () => {
  const items = await resolveItems(REGISTRY, ["dialog", "tabs"], process.cwd());
  assert.deepEqual(
    items.map((i) => i.name),
    ["eris-core", "button", "dialog", "tabs"],
  );
});

test("explains an unknown component", async () => {
  await assert.rejects(resolveItems(REGISTRY, ["nope"], process.cwd()), /No component named "nope"/);
});

test("the published eris.json schema matches the config init writes", async () => {
  const schema = JSON.parse(
    await readFile(new URL("../../../apps/www/public/schema/eris.json", import.meta.url), "utf8"),
  );
  assert.equal(schema.$id, config.$schema);
  assert.deepEqual(Object.keys(config).sort(), Object.keys(schema.properties).sort());
  for (const key of ["aliases", "paths"] as const) {
    assert.deepEqual(Object.keys(config[key]).sort(), Object.keys(schema.properties[key].properties).sort());
  }
});

test("drops the yarn dlx Plug'n'Play loader from NODE_OPTIONS for child commands", () => {
  const dlx = "/tmp/xfs-1/dlx-2/.pnp.cjs";
  assert.equal(childEnv({ NODE_OPTIONS: `--require ${dlx}` }).NODE_OPTIONS, undefined);
  assert.equal(
    childEnv({ NODE_OPTIONS: `--max-old-space-size=4096 --require ${dlx} --experimental-loader /tmp/dlx/.pnp.loader.mjs` })
      .NODE_OPTIONS,
    "--max-old-space-size=4096",
  );
  assert.equal(childEnv({ NODE_OPTIONS: `-r=${dlx} --require ./setup.cjs` }).NODE_OPTIONS, "--require ./setup.cjs");
  const plain = { NODE_OPTIONS: "--max-old-space-size=4096", PATH: "/bin" };
  assert.equal(childEnv(plain), plain);
});

// A project set up during the beta keeps its lib files: `add` skips files that differ.
test("every component added to a beta project imports only what its lib files export", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "eris-beta-"));
  try {
    await cp(new URL("./fixtures/beta-lib", import.meta.url), join(cwd, config.paths.lib), {
      recursive: true,
    });
    const index = JSON.parse(await readFile(join(REGISTRY, "registry.json"), "utf8")) as {
      items: { name: string }[];
    };
    await installItems(
      cwd,
      { ...config, registry: REGISTRY },
      index.items.map((i) => i.name),
      { skipInstall: true },
    );

    const missing: string[] = [];
    for (const file of await readdir(join(cwd, "src"), { recursive: true })) {
      if (!/\.(astro|ts)$/.test(file)) continue;
      const src = await readFile(join(cwd, "src", file), "utf8");
      for (const [, names, lib] of src.matchAll(
        /import\s*(?:type\s*)?\{([^}]+)\}\s*from\s*["']@\/lib\/eris\/([\w-]+)["']/g,
      )) {
        const libSrc = await readFile(join(cwd, config.paths.lib, `${lib}.ts`), "utf8").catch(() => "");
        for (const name of names
          .split(",")
          .map((n) => n.replace(/^\s*type\s+/, "").trim())
          .filter(Boolean)) {
          if (
            !new RegExp(
              `export\\s+(?:async\\s+)?(?:function|const|let|type|interface|class)\\s+${name}\\b`,
            ).test(libSrc)
          ) {
            missing.push(`${file}: ${name} from ${lib}`);
          }
        }
      }
    }
    assert.deepEqual(missing, []);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
