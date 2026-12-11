import { dirname, join, posix } from "node:path";
import { atRule, parse, type AtRule } from "postcss";
import type { ErisConfig } from "./config.ts";
import type { RegistryFile } from "./registry.ts";

export const THEME_FILE = "eris-theme.css";

/** Where a registry file lands in the user's project, relative to the project root. */
export function targetPath(file: RegistryFile, config: ErisConfig): string {
  const p = file.path;
  if (p.startsWith("lib/eris/")) return posix.join(config.paths.lib, p.slice("lib/eris/".length));
  if (p.startsWith("components/")) return posix.join(config.paths.components, p.slice("components/".length));
  if (p === "styles/theme.css") return posix.join(posix.dirname(config.css), THEME_FILE);
  throw new Error(`Do not know where to put ${p}`);
}

/** Point the component's imports at the user's aliases. */
export function rewrite(content: string, config: ErisConfig): string {
  return content.replaceAll(/(["'])@\/lib\/eris(?=[/"'])/g, `$1${config.aliases.lib}`);
}

/** Add `@import "./eris-theme.css";` right after the Tailwind import. Returns null if already there. */
export function addThemeImport(css: string): string | null {
  const root = parse(css);
  let tailwind: AtRule | undefined;
  let pastImports = false;
  for (const node of root.nodes) {
    if (node.type === "comment") continue;
    if (node.type !== "atrule" || node.nodes) {
      pastImports = true;
      continue;
    }
    if (node.name.toLowerCase() !== "import") continue;

    const target = node.params.match(/^(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^\s)]+))/i);
    const path = (target?.[1] ?? target?.[2] ?? target?.[3])?.split(/[?#]/, 1)[0];
    if (path === "tailwindcss") tailwind ??= node;
    if (path === THEME_FILE || path === `./${THEME_FILE}`) {
      if (!pastImports || !tailwind) return null;
      tailwind.after(node);
      return root.toString();
    }
  }

  if (!tailwind) {
    tailwind = atRule({ name: "import", params: '"tailwindcss"' });
    if (root.first?.type === "atrule" && root.first.name.toLowerCase() === "charset") {
      root.first.after(tailwind);
    } else {
      root.prepend(tailwind);
    }
  }
  const theme = atRule({ name: "import", params: `"./${THEME_FILE}"`, raws: { before: "\n" } });
  tailwind.after(theme);
  if (theme === root.last) root.raws.semicolon = true;
  return root.toString();
}

export const abs = (cwd: string, rel: string) => join(cwd, rel);
export const parent = dirname;
