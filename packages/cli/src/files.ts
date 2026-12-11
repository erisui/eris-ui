import { dirname, join, posix } from "node:path";
import { parse } from "postcss";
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
  let charsetEnd = 0;
  let tailwindEnd = 0;
  for (const node of root.nodes) {
    if (node.type !== "atrule" || node.nodes) continue;
    const name = node.name.toLowerCase();
    if (name === "charset") charsetEnd = node.source!.end!.offset;
    if (name !== "import") continue;

    const target = node.params.match(/^(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^\s)]+))/i);
    const path = target?.[1] ?? target?.[2] ?? target?.[3];
    if (path === THEME_FILE || path === `./${THEME_FILE}`) return null;
    if (path === "tailwindcss") tailwindEnd ||= node.source!.end!.offset;
  }

  const line = `@import "./${THEME_FILE}";`;
  const bom = root.source!.input.hasBOM ? 1 : 0;
  const at = bom + (tailwindEnd || charsetEnd);
  const imports = tailwindEnd ? line : `@import "tailwindcss";\n${line}`;
  if (at === bom) return `${css.slice(0, bom)}${imports}\n\n${css.slice(bom)}`;
  const separator = css[at - 1] === ";" ? "\n" : ";\n";
  return css.slice(0, at) + separator + imports + css.slice(at);
}

export const abs = (cwd: string, rel: string) => join(cwd, rel);
export const parent = dirname;
