#!/usr/bin/env node
/**
 * Installs components with the locally built CLI into a fresh Astro project, the way a user
 * would, and fails unless that project passes `astro check` and `astro build`.
 * Needs `pnpm build` first (packages/cli/dist and apps/www/public/r) and network access for npm.
 *
 *   pnpm test:install
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "packages/cli/dist/index.js");
const registry = join(root, "apps/www/public/r");
const COMPONENTS = ["dialog", "combobox", "date-picker", "toast", "avatar-stack"];

// The versions the workspace builds and checks with, so a pass here means the same Astro.
const version = (name) =>
  JSON.parse(readFileSync(join(root, "apps/www/node_modules", name, "package.json"), "utf8")).version;
// A fresh project has no pnpm settings: drop the npm_* variables `pnpm test:install` exports.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^npm_/i.test(key)));

const dir = mkdtempSync(join(tmpdir(), "eris-install-"));
const run = (cmd, args) => {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { cwd: dir, env, stdio: "inherit" });
};
const write = (file, content) => {
  mkdirSync(dirname(join(dir, file)), { recursive: true });
  writeFileSync(join(dir, file), content);
};

try {
  write(
    "package.json",
    JSON.stringify(
      {
        name: "eris-install-smoke",
        private: true,
        type: "module",
        dependencies: { astro: version("astro") },
        devDependencies: { "@astrojs/check": version("@astrojs/check"), typescript: version("typescript") },
      },
      null,
      2,
    ),
  );
  write(
    "astro.config.mjs",
    'import { defineConfig } from "astro/config";\n\nexport default defineConfig({});\n',
  );
  write(
    "tsconfig.json",
    JSON.stringify(
      { extends: "astro/tsconfigs/strict", include: [".astro/types.d.ts", "**/*"], exclude: ["dist"] },
      null,
      2,
    ),
  );
  // As in the minimal create-astro template; `astro add` needs src/ to exist.
  write("src/pages/index.astro", "<h1>Astro</h1>\n");
  // npm writes package-lock.json, so the CLI installs with npm too.
  run("npm", ["install", "--no-audit", "--no-fund"]);

  run("node", [cli, "init", "--registry", registry]);
  run("node", [cli, "add", ...COMPONENTS]);

  // Render the docs' Basic demos, which import from @/components/ui as a user's code would.
  for (const name of COMPONENTS) {
    cpSync(join(root, `apps/www/src/demos/${name}/Basic.astro`), join(dir, `src/demos/${name}.astro`));
  }
  write(
    "src/pages/index.astro",
    `---
import "../styles/global.css";
import Toaster from "@/components/ui/toast/Toaster.astro";
import Dialog from "../demos/dialog.astro";
import Combobox from "../demos/combobox.astro";
import DatePicker from "../demos/date-picker.astro";
import Toast from "../demos/toast.astro";
import AvatarStack from "../demos/avatar-stack.astro";
---

<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>Eris UI install check</title>
  </head>
  <body>
    <Dialog />
    <Combobox />
    <DatePicker />
    <Toast />
    <AvatarStack />
    <Toaster />
  </body>
</html>
`,
  );

  run("npx", ["astro", "check", "--minimumFailingSeverity", "warning"]);
  run("npx", ["astro", "build"]);

  const html = readFileSync(join(dir, "dist/index.html"), "utf8");
  const missing = COMPONENTS.filter((name) => !html.includes(`data-eris="${name}"`));
  if (missing.length) throw new Error(`dist/index.html does not render: ${missing.join(", ")}`);
  console.log(`\nA fresh Astro ${version("astro")} project builds with ${COMPONENTS.join(", ")}.`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
