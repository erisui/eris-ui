import { readFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { isPackageSpec } from "./pm.ts";

export interface RegistryFile {
  path: string;
  type: string;
  content: string;
}

export interface RegistryItem {
  name: string;
  type: string;
  title: string;
  description: string;
  dependencies: string[];
  registryDependencies: string[];
  files: RegistryFile[];
}

export class RegistryError extends Error {}

const isUrl = (s: string) => /^https?:\/\//.test(s);
const TIMEOUT_MS = 15_000;

const isStrings = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === "string");

/** Check registry JSON before the CLI writes its files or installs its dependencies. */
function parseItem(data: unknown, source: string): RegistryItem {
  const item = data as Partial<RegistryItem> | null;
  if (
    typeof item?.name !== "string" ||
    !Array.isArray(item.files) ||
    !item.files.every((f) => typeof f?.path === "string" && typeof f.content === "string") ||
    (item.dependencies !== undefined && !isStrings(item.dependencies)) ||
    (item.registryDependencies !== undefined && !isStrings(item.registryDependencies))
  )
    throw new RegistryError(`${source} is not a valid registry item.`);
  const dependencies = item.dependencies ?? [];
  const bad = dependencies.find((d) => !isPackageSpec(d));
  if (bad !== undefined)
    throw new RegistryError(
      `${source} lists the unsafe dependency ${JSON.stringify(bad)}. Expected an npm package name and optional version.`,
    );
  return { ...item, dependencies, registryDependencies: item.registryDependencies ?? [] } as RegistryItem;
}

export async function fetchItem(registry: string, name: string, cwd: string): Promise<RegistryItem> {
  if (!/^[a-z0-9-]+$/.test(name)) throw new RegistryError(`"${name}" is not a valid component name.`);

  if (!isUrl(registry)) {
    const dir = isAbsolute(registry) ? registry : resolve(cwd, registry);
    const file = join(dir, `${name}.json`);
    let raw: string;
    try {
      raw = await readFile(file, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
        throw new RegistryError(`No component named "${name}" in ${dir}.`);
      }
      const message = err instanceof Error ? err.message : String(err);
      throw new RegistryError(`Could not read ${file}: ${message}`);
    }
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new RegistryError(`Invalid JSON in ${file}: ${message}`);
    }
    return parseItem(data, file);
  }

  const url = `${registry.replace(/\/$/, "")}/${name}.json`;
  const fail = (err: unknown, message: string) =>
    new RegistryError(
      (err as Error)?.name === "TimeoutError"
        ? `${url} did not respond within ${TIMEOUT_MS / 1000} seconds.`
        : message,
    );
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    throw fail(err, `Could not reach ${url}. Check your connection.`);
  }
  if (res.status === 404) throw new RegistryError(`No component named "${name}".`);
  if (!res.ok) {
    // The registry server can explain itself, for example an expired license.
    const body = await res.text().catch(() => "");
    let message = body;
    try {
      message = (JSON.parse(body) as { message?: string }).message ?? body;
    } catch {}
    throw new RegistryError(`${res.status} from ${url}${message ? `: ${message}` : ""}`);
  }
  let data: unknown;
  try {
    data = await res.json();
  } catch (err) {
    throw fail(err, `${url} did not return JSON.`);
  }
  return parseItem(data, url);
}

/** Fetch the named items and everything they depend on, dependencies first. */
export async function resolveItems(registry: string, names: string[], cwd: string): Promise<RegistryItem[]> {
  const order: RegistryItem[] = [];
  const seen = new Map<string, Promise<RegistryItem>>();
  const visiting = new Set<string>();

  const visit = async (name: string): Promise<void> => {
    if (order.some((i) => i.name === name)) return;
    if (visiting.has(name)) throw new RegistryError(`Circular dependency through "${name}".`);
    visiting.add(name);
    if (!seen.has(name)) seen.set(name, fetchItem(registry, name, cwd));
    const item = await seen.get(name)!;
    for (const dep of item.registryDependencies) await visit(dep);
    visiting.delete(name);
    if (!order.some((i) => i.name === name)) order.push(item);
  };

  for (const name of names) await visit(name);
  return order;
}
