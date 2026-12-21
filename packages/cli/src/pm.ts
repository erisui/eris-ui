import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

const MANAGERS: PackageManager[] = ["npm", "pnpm", "yarn", "bun"];
const LOCKFILES: [string, PackageManager][] = [
  ["pnpm-lock.yaml", "pnpm"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["yarn.lock", "yarn"],
  ["package-lock.json", "npm"],
];

/**
 * The manager named by the closest lockfile or `packageManager` field, from `cwd` up to the
 * filesystem root: a package inside a monorepo has neither and uses its workspace root's.
 */
export function detectPackageManager(cwd: string): PackageManager {
  for (let dir = resolve(cwd); ;) {
    const lockfile = LOCKFILES.find(([file]) => existsSync(join(dir, file)));
    if (lockfile) return lockfile[1];
    const declared = declaredPackageManager(dir);
    if (declared) return declared;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const agent = process.env.npm_config_user_agent ?? "";
  if (agent.startsWith("pnpm")) return "pnpm";
  if (agent.startsWith("bun")) return "bun";
  if (agent.startsWith("yarn")) return "yarn";
  return "npm";
}

/** `pnpm` for `"packageManager": "pnpm@10.34.9"`. */
function declaredPackageManager(dir: string): PackageManager | undefined {
  try {
    const field = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))?.packageManager;
    return typeof field === "string" ? MANAGERS.find((pm) => pm === field.split("@")[0]) : undefined;
  } catch {
    return undefined; // no package.json here, or one that is not JSON: keep walking up
  }
}

export async function readPackageJson(cwd: string): Promise<Record<string, any> | null> {
  const file = join(cwd, "package.json");
  if (!existsSync(file)) return null;
  return JSON.parse(await readFile(file, "utf8"));
}

export function installedDeps(pkg: Record<string, any>): Set<string> {
  return new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]);
}

/**
 * The environment for commands the CLI runs in the user's project. `yarn dlx` starts the CLI
 * with NODE_OPTIONS pointing at its own throwaway Plug'n'Play loader. Passed on, that loader
 * breaks the project's package manager (Yarn 1 fails with "Cannot find module 'pnpapi'"),
 * so drop it and keep any other options.
 */
export function childEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const isPnp = (value: string) => /\.pnp\.(c?js|loader\.mjs)/.test(value);
  const options = env.NODE_OPTIONS;
  if (!options || !isPnp(options)) return env;
  // Whitespace splits tokens except inside "double quotes" (where \ escapes, as Node reads them),
  // 'single quotes' or after a backslash, so a path with spaces stays one token. Kept tokens
  // keep their quotes.
  const tokens = options.match(/(?:"(?:\\.|[^"\\])*"?|'[^']*'?|\\\s|\S)+/g) ?? [];
  const kept: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const flag = token.match(/^(--require|-r|--loader|--experimental-loader|--import)(=.*)?$/);
    if (!flag) kept.push(token);
    else if (flag[2]) {
      if (!isPnp(flag[2])) kept.push(token);
    } else {
      const value = tokens[++i] ?? "";
      if (!isPnp(value)) kept.push(token, value);
    }
  }
  const next = { ...env };
  if (kept.length) next.NODE_OPTIONS = kept.join(" ");
  else delete next.NODE_OPTIONS;
  return next;
}

/**
 * An npm package name with an optional version, tag or `~` range, for example `@zag-js/dialog@~1.2.0`.
 * It allows no flags, URLs, paths, spaces or characters a shell treats as syntax.
 */
export function isPackageSpec(spec: string): boolean {
  return /^(?:@[a-z0-9][\w.~-]*\/)?[a-z0-9][\w.~-]*(?:@[\w.~+-]+)?$/i.test(spec);
}

export function run(cmd: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env: childEnv(),
      stdio: "inherit",
      // Package managers are .cmd shims on Windows and only start through cmd.exe. That is safe
      // because args are fixed words or registry dependencies that passed isPackageSpec.
      shell: process.platform === "win32",
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}`)),
    );
  });
}

export function addArgs(pm: PackageManager, deps: string[]): [string, string[]] {
  return pm === "npm" ? ["npm", ["install", ...deps]] : [pm, ["add", ...deps]];
}

/** `astro add tailwind`, run through the project's package manager. */
export function astroAddArgs(pm: PackageManager): [string, string[]] {
  if (pm === "npm") return ["npx", ["astro", "add", "tailwind", "--yes"]];
  if (pm === "bun") return ["bunx", ["astro", "add", "tailwind", "--yes"]];
  return [pm, ["astro", "add", "tailwind", "--yes"]];
}
