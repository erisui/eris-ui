import { dirname, isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
import { atRule, parse, type AtRule } from "postcss";
import type { ErisConfig } from "./config.ts";
import type { RegistryFile } from "./registry.ts";

export const THEME_FILE = "eris-theme.css";

/** The project folder a registry file must stay inside, and where it lands, both relative to the project root. */
function place(file: RegistryFile, config: ErisConfig): [base: string, rel: string] {
  const p = file.path;
  if (/[\0\\]/.test(p) || posix.isAbsolute(p) || win32.isAbsolute(p) || p.split("/").includes(".."))
    throw new Error(`Refusing the unsafe registry path ${JSON.stringify(p)}.`);
  if (p.startsWith("lib/eris/"))
    return [config.paths.lib, posix.join(config.paths.lib, p.slice("lib/eris/".length))];
  if (p.startsWith("components/"))
    return [config.paths.components, posix.join(config.paths.components, p.slice("components/".length))];
  if (p === "styles/theme.css") return [".", posix.join(posix.dirname(config.css), THEME_FILE)];
  throw new Error(`Do not know where to put ${p}`);
}

/** Where a registry file lands in the user's project, relative to the project root. */
export function targetPath(file: RegistryFile, config: ErisConfig): string {
  return place(file, config)[1];
}

/** The absolute path of `rel`. Throws unless it is strictly inside both `cwd` and `base`. Both are relative to `cwd`. */
export function resolveInside(cwd: string, base: string, rel: string): string {
  if (base.includes("\0") || rel.includes("\0"))
    throw new Error(`Refusing ${JSON.stringify(rel)}: paths may not contain NUL bytes.`);
  const dest = resolve(cwd, rel);
  const outside = (folder: string) => {
    const from = relative(resolve(cwd, folder), dest);
    return !from || from === ".." || from.startsWith(`..${sep}`) || isAbsolute(from);
  };
  // paths.lib and paths.components come from eris.json, so they can point outside the project too.
  if (outside(".")) throw new Error(`Refusing ${rel}: it is outside the project.`);
  if (outside(base)) throw new Error(`Refusing ${rel}: it is outside ${base}.`);
  return dest;
}

/** A registry file's path relative to the project root, and the absolute path to read or write. */
export function destination(cwd: string, file: RegistryFile, config: ErisConfig) {
  const [base, rel] = place(file, config);
  return { rel, dest: resolveInside(cwd, base, rel) };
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
  const ensureTailwind = () => {
    if (tailwind) return tailwind;
    tailwind = atRule({ name: "import", params: '"tailwindcss"' });
    if (root.first?.type === "atrule" && root.first.name.toLowerCase() === "charset") {
      root.first.after(tailwind);
    } else {
      root.prepend(tailwind);
    }
    return tailwind;
  };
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
      if (!pastImports) return null;
      ensureTailwind().after(node);
      return root.toString();
    }
  }

  const tw = ensureTailwind();
  const theme = atRule({ name: "import", params: `"./${THEME_FILE}"`, raws: { before: "\n" } });
  tw.after(theme);
  if (theme === root.last) root.raws.semicolon = true;
  return root.toString();
}

export const abs = (cwd: string, rel: string) => join(cwd, rel);
export const parent = dirname;
