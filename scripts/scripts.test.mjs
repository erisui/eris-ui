import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), "eris-scripts-test-"));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function writeFile(root, relPath, content) {
  const full = join(root, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function runNode(scriptPath, args = [], cwd = repoRoot) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd,
    encoding: "utf8",
  });
}

function createNewComponentFixture(dir) {
  writeFile(
    dir,
    "packages/components/package.json",
    JSON.stringify(
      {
        name: "@eris-ui/components",
        dependencies: {
          "@zag-js/vanilla": "^1.0.0",
        },
      },
      null,
      2,
    ) + "\n",
  );
  writeFile(
    dir,
    "packages/components/src/registry.ts",
    [
      'import type { RegistryMeta } from "./lib/eris/meta";',
      'import accordion from "./components/accordion/meta";',
      "",
      "export const registry: RegistryMeta[] = [accordion];",
      "",
    ].join("\n"),
  );
  writeFile(
    dir,
    "apps/www/src/nav.ts",
    [
      "export const nav = [",
      '      { href: "/docs/components/accordion/", label: "Accordion" },',
      '      { href: "/docs/components/tabs/", label: "Tabs" },',
      "];",
      "",
    ].join("\n"),
  );
  writeFile(
    dir,
    "apps/playground/src/layouts/Base.astro",
    ["<nav>", '  <a href="/second" class="hover:text-foreground">Second page</a>', "</nav>", ""].join("\n"),
  );
}

function createCheckComponentsFixture(dir) {
  mkdirSync(join(dir, "scripts"), { recursive: true });
  copyFileSync(join(repoRoot, "scripts/check-components.mjs"), join(dir, "scripts/check-components.mjs"));

  writeFile(
    dir,
    "packages/components/package.json",
    JSON.stringify({ dependencies: { "@zag-js/vanilla": "^1.0.0", "@zag-js/widget": "^1.0.0" } }, null, 2),
  );
  writeFile(
    dir,
    "packages/components/src/registry.ts",
    'import widget from "./components/widget/meta";\nexport const registry = [widget];\n',
  );
  writeFile(
    dir,
    "packages/components/src/components/widget/meta.ts",
    [
      "export default {",
      '  name: "widget",',
      '  dependencies: ["@zag-js/widget", "@zag-js/vanilla"],',
      '  files: ["components/widget/Widget.astro", "components/widget/widget.ts"],',
      "};",
      "",
    ].join("\n"),
  );
  writeFile(
    dir,
    "packages/components/src/components/widget/Widget.astro",
    '<div data-eris="widget"><div data-part="positioner" class="z-(--z-index)"></div></div>\n',
  );
  writeFile(
    dir,
    "packages/components/src/components/widget/widget.ts",
    'import * as widget from "@zag-js/widget";\nexport const createWidget = () => widget;\n',
  );
  writeFile(dir, "apps/playground/src/layouts/Base.astro", '<nav><a href="/widget">Widget</a></nav>\n');
  writeFile(
    dir,
    "apps/playground/src/pages/widget.astro",
    'import Widget from "@eris/components/widget/Widget.astro";\n<Widget />\n',
  );
  writeFile(dir, "apps/playground/tests/theme.spec.ts", 'const STATES = {\n  "/widget": {},\n};\n');
  writeFile(
    dir,
    "apps/playground/tests/widget.spec.ts",
    "test('ok', async ({ page }) => { await leaveAndReturn(page, 'Widget', '/widget'); await expectNoSeriousViolations(page); });\n",
  );
  writeFile(
    dir,
    "apps/www/src/nav.ts",
    'export const nav = [{ href: "/docs/components/widget/", label: "Widget" }];\n',
  );
  writeFile(dir, "apps/www/src/demos/widget/Basic.astro", "<div />\n");
  writeFile(
    dir,
    "apps/www/src/content/docs/components/widget.mdx",
    [
      "---",
      "title: Widget",
      "description: A test widget.",
      "---",
      'import Basic from "../../../demos/widget/Basic.astro";',
      'import basicSrc from "../../../demos/widget/Basic.astro?raw";',
      '<Demo id="basic" source={basicSrc}><Basic /></Demo>',
      '<Install name="widget" />',
      "## Parts",
      "",
    ].join("\n"),
  );

  for (const required of [
    "apps/www/src/lib/markdown.ts",
    "apps/www/src/pages/llms.txt.ts",
    "apps/www/src/pages/llms-full.txt.ts",
    "apps/www/src/pages/docs/[...slug].md.ts",
    "apps/www/src/pages/docs.md.ts",
    "apps/www/worker.mjs",
  ]) {
    writeFile(dir, required, "// fixture\n");
  }
}

function createCheckThemeFixture(dir) {
  mkdirSync(join(dir, "scripts"), { recursive: true });
  copyFileSync(join(repoRoot, "scripts/check-theme.mjs"), join(dir, "scripts/check-theme.mjs"));

  writeFile(
    dir,
    "packages/components/src/styles/theme.css",
    [
      ":root {",
      "  --eris-surface: #191919;",
      "  --eris-foreground: #f5f5f5;",
      "  --eris-accent-top: #496ed8;",
      "  --eris-accent-bottom: #3a65df;",
      "  --eris-accent-highlight: #6284d9;",
      "  --eris-accent-border: #2f56c8;",
      "  --eris-ring: #628af7;",
      "}",
      '[data-theme="light"] {',
      "  --eris-surface: #ffffff;",
      "  --eris-foreground: #141414;",
      "}",
      ".eris-accent {",
      "  color: #fff;",
      "}",
      "@keyframes eris-pop-in {",
      "  from { opacity: 0; transform: translateY(4px); }",
      "}",
      "@media (prefers-reduced-motion: reduce) {",
      "  @keyframes eris-pop-in {",
      "    from { opacity: 0; }",
      "  }",
      "}",
      "",
    ].join("\n"),
  );
  writeFile(
    dir,
    "packages/components/src/components/button/variants.ts",
    'export const variants = {\n  accent: "eris-accent hover:[--eris-accent-top:var(--eris-accent-bottom)]",\n};\n',
  );
  writeFile(
    dir,
    "packages/components/src/components/widget/Widget.astro",
    '<div class="bg-(--eris-surface) text-(--eris-foreground) transition-[transform,opacity] motion-reduce:transition-opacity"></div>\n',
  );
}

describe("scripts/new-component.mjs", () => {
  const script = join(repoRoot, "scripts/new-component.mjs");

  test("scaffolds expected files and registrations for a Zag component", () => {
    withTempDir((dir) => {
      createNewComponentFixture(dir);
      const res = runNode(script, ["badge-card", "--parts", "Item,Trigger", "--root", dir]);
      assert.equal(res.status, 0, res.stderr);

      for (const rel of [
        "packages/components/src/components/badge-card/meta.ts",
        "packages/components/src/components/badge-card/BadgeCard.astro",
        "packages/components/src/components/badge-card/BadgeCardItem.astro",
        "packages/components/src/components/badge-card/BadgeCardTrigger.astro",
        "packages/components/src/components/badge-card/badge-card.ts",
        "apps/playground/src/pages/badge-card.astro",
        "apps/playground/tests/badge-card.spec.ts",
        "apps/www/src/demos/badge-card/Basic.astro",
        "apps/www/src/content/docs/components/badge-card.mdx",
      ]) {
        assert.ok(existsSync(join(dir, rel)), `expected ${rel} to exist`);
      }

      const registry = readFileSync(join(dir, "packages/components/src/registry.ts"), "utf8");
      assert.match(registry, /import badgeCard from "\.\/components\/badge-card\/meta";/);
      assert.match(registry, /\[accordion, badgeCard\]/);

      const nav = readFileSync(join(dir, "apps/www/src/nav.ts"), "utf8");
      const badgeIdx = nav.indexOf("/docs/components/badge-card/");
      const tabsIdx = nav.indexOf("/docs/components/tabs/");
      assert.ok(badgeIdx > -1 && badgeIdx < tabsIdx, "expected alphabetical nav insertion");

      const base = readFileSync(join(dir, "apps/playground/src/layouts/Base.astro"), "utf8");
      assert.match(base, /href="\/badge-card"/);

      const pkg = JSON.parse(readFileSync(join(dir, "packages/components/package.json"), "utf8"));
      assert.equal(pkg.dependencies["@zag-js/badge-card"], "^1.0.0");
    });
  });

  test("scaffolds a static component with --no-zag without adding dependencies", () => {
    withTempDir((dir) => {
      createNewComponentFixture(dir);
      const res = runNode(script, ["pill", "--no-zag", "--root", dir]);
      assert.equal(res.status, 0, res.stderr);

      assert.ok(existsSync(join(dir, "packages/components/src/components/pill/Pill.astro")));
      assert.ok(!existsSync(join(dir, "packages/components/src/components/pill/pill.ts")));

      const pkg = JSON.parse(readFileSync(join(dir, "packages/components/package.json"), "utf8"));
      assert.deepEqual(pkg.dependencies, { "@zag-js/vanilla": "^1.0.0" });
    });
  });

  test("is idempotent on duplicate reruns (preserves existing files and avoids duplicate entries)", () => {
    withTempDir((dir) => {
      createNewComponentFixture(dir);
      const first = runNode(script, ["badge", "--no-zag", "--root", dir]);
      assert.equal(first.status, 0, first.stderr);

      const astroPath = join(dir, "packages/components/src/components/badge/Badge.astro");
      writeFileSync(astroPath, "<!-- customized -->\n");

      const second = runNode(script, ["badge", "--no-zag", "--root", dir]);
      assert.equal(second.status, 0, second.stderr);
      assert.match(second.stdout, /exists\s+packages\/components\/src\/components\/badge\/Badge\.astro/);
      assert.match(second.stdout, /current\s+packages\/components\/src\/registry\.ts/);
      assert.equal(readFileSync(astroPath, "utf8"), "<!-- customized -->\n");

      const registry = readFileSync(join(dir, "packages/components/src/registry.ts"), "utf8");
      assert.equal(registry.match(/\.\/components\/badge\/meta/g)?.length, 1);
      const nav = readFileSync(join(dir, "apps/www/src/nav.ts"), "utf8");
      assert.equal(nav.match(/\/docs\/components\/badge\//g)?.length, 1);
      const base = readFileSync(join(dir, "apps/playground/src/layouts/Base.astro"), "utf8");
      assert.equal(base.match(/href="\/badge"/g)?.length, 1);
    });
  });

  test("rejects invalid or missing component names", () => {
    const bad = runNode(script, ["BadName"]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /Usage:/);

    const missing = runNode(script, []);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /Usage:/);
  });
});

describe("scripts/check-components.mjs", () => {
  test("passes on the real repository", () => {
    const res = runNode(join(repoRoot, "scripts/check-components.mjs"));
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /\d+ components complete:/);
  });

  test("passes on the minimal valid fixture", () => {
    withTempDir((dir) => {
      createCheckComponentsFixture(dir);
      const res = runNode(join(dir, "scripts/check-components.mjs"), [], dir);
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /1 components complete: widget/);
    });
  });

  test("fails when meta.ts is missing", () => {
    withTempDir((dir) => {
      createCheckComponentsFixture(dir);
      rmSync(join(dir, "packages/components/src/components/widget/meta.ts"));
      const res = runNode(join(dir, "scripts/check-components.mjs"), [], dir);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /widget: has no meta\.ts/);
    });
  });

  test("fails when TODO is left behind", () => {
    withTempDir((dir) => {
      createCheckComponentsFixture(dir);
      writeFile(
        dir,
        "packages/components/src/components/widget/Widget.astro",
        '<div data-eris="widget"><!-- TODO --></div>\n',
      );
      const res = runNode(join(dir, "scripts/check-components.mjs"), [], dir);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /widget: components\/widget\/Widget\.astro still has TODO/);
    });
  });

  test("fails when a positioner is missing a z-index class", () => {
    withTempDir((dir) => {
      createCheckComponentsFixture(dir);
      writeFile(
        dir,
        "packages/components/src/components/widget/Widget.astro",
        '<div data-eris="widget"><div data-part="positioner"></div></div>\n',
      );
      const res = runNode(join(dir, "scripts/check-components.mjs"), [], dir);
      assert.equal(res.status, 1);
      assert.match(
        res.stderr,
        /widget: components\/widget\/Widget\.astro positioner is missing a z-index class/,
      );
    });
  });

  test("fails when theme.spec.ts STATES entry is missing", () => {
    withTempDir((dir) => {
      createCheckComponentsFixture(dir);
      writeFile(dir, "apps/playground/tests/theme.spec.ts", "const STATES = {};\n");
      const res = runNode(join(dir, "scripts/check-components.mjs"), [], dir);
      assert.equal(res.status, 1);
      assert.match(
        res.stderr,
        /widget: playground page \/widget is not in STATES in apps\/playground\/tests\/theme\.spec\.ts/,
      );
    });
  });
});

describe("scripts/check-theme.mjs", () => {
  test("passes on the real repository", () => {
    const res = runNode(join(repoRoot, "scripts/check-theme.mjs"));
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /^theme: /);
  });

  test("passes on the minimal valid fixture", () => {
    withTempDir((dir) => {
      createCheckThemeFixture(dir);
      const res = runNode(join(dir, "scripts/check-theme.mjs"), [], dir);
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /^theme: /);
    });
  });

  test("fails on hard-coded color literals", () => {
    withTempDir((dir) => {
      createCheckThemeFixture(dir);
      writeFile(
        dir,
        "packages/components/src/components/widget/Widget.astro",
        '<div class="bg-white text-[#ff0000]"></div>\n',
      );
      const res = runNode(join(dir, "scripts/check-theme.mjs"), [], dir);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /hard-codes "bg-white"/);
      assert.match(res.stderr, /hard-codes "#ff0000"/);
    });
  });

  test("fails on outline transitions", () => {
    withTempDir((dir) => {
      createCheckThemeFixture(dir);
      writeFile(
        dir,
        "packages/components/src/components/widget/Widget.astro",
        '<div class="transition-colors"></div>\n',
      );
      const res = runNode(join(dir, "scripts/check-theme.mjs"), [], dir);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /"transition-colors" transitions outline-color/);
    });
  });

  test("fails when motion lacks a motion-reduce: variant", () => {
    withTempDir((dir) => {
      createCheckThemeFixture(dir);
      writeFile(
        dir,
        "packages/components/src/components/widget/Widget.astro",
        '<div class="transition-transform"></div>\n',
      );
      const res = runNode(join(dir, "scripts/check-theme.mjs"), [], dir);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /moves something with no motion-reduce: variant/);
    });
  });

  test("fails when a color token is missing a light value", () => {
    withTempDir((dir) => {
      createCheckThemeFixture(dir);
      const themePath = join(dir, "packages/components/src/styles/theme.css");
      const updated = readFileSync(themePath, "utf8").replace("  --eris-surface: #ffffff;\n", "");
      writeFileSync(themePath, updated);
      const res = runNode(join(dir, "scripts/check-theme.mjs"), [], dir);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /--eris-surface has no light value/);
    });
  });
});
