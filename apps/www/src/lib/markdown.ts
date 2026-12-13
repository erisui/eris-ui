import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CollectionEntry } from "astro:content";
import type { PhrasingContent, Root, RootContent } from "mdast";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import { unified } from "unified";
import { registry } from "@eris/registry";
import { LINKS, SITE, cliCommand } from "../const";
import type { ComponentDirectoryItem } from "./components-directory";
import { docsNav } from "../nav";
import {
  COMPONENTS_DIRECTORY_PATH,
  COMPONENTS_DIRECTORY_TITLE,
  componentsDirectoryDescription,
  getComponentRegistryMetadata,
  renderComponentsDirectoryMarkdown,
} from "./components-directory-markdown";

function findWwwRoot(): string {
  for (const start of [process.cwd(), dirname(fileURLToPath(import.meta.url))]) {
    let dir = start;
    for (let i = 0; i < 6; i++) {
      if (existsSync(resolve(dir, "astro.config.mjs"))) return dir;
      if (existsSync(resolve(dir, "apps/www/astro.config.mjs"))) return resolve(dir, "apps/www");
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  throw new Error("markdown compiler: could not locate apps/www root (astro.config.mjs)");
}

const wwwRoot = findWwwRoot();
const contentDocsRoot = resolve(wwwRoot, "src/content/docs");
const componentsSrcRoot = resolve(wwwRoot, "../../packages/components/src");

interface EstreeNode {
  type: string;
  body?: EstreeNode[];
  source?: { value?: unknown };
  specifiers?: { type: string; local?: { name: string } }[];
  expression?: {
    type: string;
    value?: unknown;
    name?: string;
    expressions?: unknown[];
    quasis?: { value: { cooked?: string; raw: string } }[];
  };
}

interface MdxAttribute {
  type: string;
  name?: string;
  value?:
    | string
    | null
    | {
        type: string;
        value?: string;
        data?: { estree?: EstreeNode };
      };
}

interface MdxNode {
  type: string;
  name?: string;
  attributes?: MdxAttribute[];
  children?: (MdxNode | RootContent | PhrasingContent)[];
  value?: string;
  data?: { estree?: EstreeNode };
}

/** Canonical HTML pathname for a docs content entry id (always ends with `/`). */
export function canonicalPathForDoc(id: string): string {
  return id === "index" ? "/docs/" : `/docs/${id}/`;
}

/** Clean Markdown pathname for a docs content entry id. */
export function markdownPathForDoc(id: string): string {
  return id === "index" ? "/docs/index.md" : `/docs/${id}.md`;
}

/** Clean Markdown pathname for any canonical docs pathname (e.g. `/docs/components/dialog/` -> `/docs/components/dialog.md`). */
export function markdownPathForPathname(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "");
  if (!clean || clean === "/docs") return "/docs/index.md";
  return `${clean}.md`;
}

const docsNavOrder = docsNav.flatMap((group) => [
  ...(group.href ? [group.href] : []),
  ...group.items.map((item) => item.href),
]);

/** Sort docs collection entries in canonical `docsNav` order. */
export function sortDocsEntries(entries: CollectionEntry<"docs">[]): CollectionEntry<"docs">[] {
  return [...entries].sort((a, b) => {
    const ai = docsNavOrder.indexOf(canonicalPathForDoc(a.id));
    const bi = docsNavOrder.indexOf(canonicalPathForDoc(b.id));
    const ra = ai === -1 ? docsNavOrder.length : ai;
    const rb = bi === -1 ? docsNavOrder.length : bi;
    return ra - rb || a.id.localeCompare(b.id);
  });
}

function getAttr(
  attrs: MdxAttribute[] | undefined,
  name: string,
): { kind: "string"; value: string } | { kind: "identifier"; name: string } | { kind: "boolean" } | undefined {
  const attr = attrs?.find((a) => a.type === "mdxJsxAttribute" && a.name === name);
  if (!attr) return undefined;
  if (attr.value === null || attr.value === undefined) return { kind: "boolean" };
  if (typeof attr.value === "string") return { kind: "string", value: attr.value };
  if (attr.value.type === "mdxJsxAttributeValueExpression") {
    const expr = attr.value.data?.estree?.body?.[0]?.expression;
    if (expr?.type === "Literal" && typeof expr.value === "string") {
      return { kind: "string", value: expr.value };
    }
    if (expr?.type === "TemplateLiteral" && (expr.expressions?.length ?? 0) === 0) {
      const value = (expr.quasis ?? []).map((q) => q.value.cooked ?? q.value.raw).join("");
      return { kind: "string", value };
    }
    if (expr?.type === "Identifier" && expr.name) {
      return { kind: "identifier", name: expr.name };
    }
  }
  return undefined;
}

function buildInstallNodes(name?: string): RootContent[] {
  const args = name ? `add ${name}` : "init";
  const nodes: RootContent[] = [
    {
      type: "code",
      lang: "sh",
      value: cliCommand(args),
    },
  ];

  if (!name) return nodes;
  const item = registry.find((entry) => entry.name === name);
  if (!item) {
    throw new Error(`markdown compiler: <Install name="${name}" /> not found in @eris/registry`);
  }

  const phrasing: PhrasingContent[] = [];
  const pushInlineCodeList = (label: string, values: string[]) => {
    if (values.length === 0) return;
    if (phrasing.length > 0) phrasing.push({ type: "text", value: " " });
    phrasing.push({ type: "text", value: `${label} ` });
    values.forEach((v, i) => {
      phrasing.push({ type: "inlineCode", value: v });
      if (i < values.length - 1) phrasing.push({ type: "text", value: ", " });
    });
    phrasing.push({ type: "text", value: "." });
  };

  pushInlineCodeList("Installs npm dependencies:", item.dependencies ?? []);
  const extraRegistry = (item.registryDependencies ?? []).filter((d) => d !== "eris-core");
  pushInlineCodeList("Also adds registry items:", extraRegistry);

  if (phrasing.length > 0) phrasing.push({ type: "text", value: " " });
  const registryUrl = `${SITE.url}/r/${name}.json`;
  phrasing.push(
    { type: "text", value: "Registry JSON: " },
    { type: "link", url: registryUrl, children: [{ type: "text", value: registryUrl }] },
  );

  nodes.push({ type: "paragraph", children: phrasing });
  return nodes;
}

function extractInlineText(node: MdxNode): string {
  if (typeof node.value === "string") return node.value;
  return (node.children ?? []).map((child) => extractInlineText(child as MdxNode)).join("");
}

function rewriteInlineMdx(node: MdxNode, sourceFile: string): void {
  if (!Array.isArray(node.children)) return;
  node.children = node.children.map((rawChild) => {
    const child = rawChild as MdxNode;
    if (child.type === "mdxJsxTextElement") {
      if (child.name === "kbd") {
        return { type: "inlineCode", value: extractInlineText(child).trim() } satisfies PhrasingContent;
      }
      throw new Error(`markdown compiler: unsupported inline JSX <${child.name}> in ${sourceFile}`);
    }
    rewriteInlineMdx(child, sourceFile);
    return child;
  });
}

/** Extract frontmatter `Props` declarations from an Astro component file. */
function extractAstroPropsBlock(filePath: string): string | null {
  const source = readFileSync(filePath, "utf8");
  const fm = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return null;
  const frontmatter = fm[1];

  const ifaceMatch = frontmatter.match(/interface Props\s*(?:extends[^{]+)?\{[\s\S]*?\}/);
  if (ifaceMatch) return ifaceMatch[0].trim();

  const typeMatch = frontmatter.match(/type Props\s*=[\s\S]*?\n\};/);
  if (typeMatch) return typeMatch[0].trim();

  const castMatch = frontmatter.match(/Astro\.props\s+as\s+(\{[^}]+\})/);
  if (castMatch) return `interface Props ${castMatch[1]}`;

  return null;
}

/** Collect exported `type Foo = ...;` definitions from a TypeScript source file. */
function extractExportedTypes(filePath: string): Map<string, string> {
  const result = new Map<string, string>();
  if (!existsSync(filePath)) return result;
  const source = readFileSync(filePath, "utf8");
  for (const match of source.matchAll(/export\s+type\s+([A-Z]\w*)\s*=\s*[\s\S]*?;/g)) {
    result.set(match[1], match[0].trim());
  }
  return result;
}

const sharedTypeDefs: Map<string, string> = new Map([
  ...extractExportedTypes(resolve(componentsSrcRoot, "lib/eris/positioning.ts")),
  ...extractExportedTypes(resolve(componentsSrcRoot, "components/button/variants.ts")),
  ...extractExportedTypes(resolve(componentsSrcRoot, "components/kbd/variants.ts")),
  ...extractExportedTypes(resolve(componentsSrcRoot, "components/heatmap/variants.ts")),
]);

/** Extract named runtime exports from a component's index.ts (ignoring `type` exports). */
function extractIndexValueExports(filePath: string): string[] {
  if (!existsSync(filePath)) return [];
  const source = readFileSync(filePath, "utf8");
  const names: string[] = [];
  for (const match of source.matchAll(/export\s*\{([\s\S]*?)\}/g)) {
    for (const raw of match[1].split(",")) {
      const token = raw.trim();
      if (!token || token.startsWith("type ")) continue;
      const alias = token.split(/\s+as\s+/i).pop()?.trim();
      if (alias) names.push(alias);
    }
  }
  return names;
}

/** Build a compact, source-verified API reference section for a component doc. */
function buildComponentSourceApiSection(componentName: string): string {
  const item = registry.find((entry) => entry.name === componentName);
  if (!item) return "";

  const lines: string[] = [
    "## Source & Imports",
    "",
    `- Registry JSON: ${SITE.url}/r/${componentName}.json`,
  ];

  const astroFiles = item.files.filter((f) => f.endsWith(".astro"));
  const indexTs = item.files.find((f) => f.endsWith("/index.ts"));

  if (astroFiles.length > 0 || indexTs) {
    lines.push("- Import paths (default `eris.json` alias `@/components/ui`):");
    for (const rel of astroFiles) {
      const symbol = basename(rel, ".astro");
      const subPath = rel.replace(/^components\//, "");
      lines.push(`  - \`import ${symbol} from "@/components/ui/${subPath}";\``);
    }
    if (indexTs) {
      const dir = dirname(indexTs).replace(/^components\//, "");
      const valueExports = extractIndexValueExports(resolve(componentsSrcRoot, indexTs));
      const spec = valueExports.length > 0 ? valueExports.join(", ") : "...";
      lines.push(`  - \`import { ${spec} } from "@/components/ui/${dir}";\``);
    }
  }

  const propBlocks: string[] = [];
  for (const rel of astroFiles) {
    const abs = resolve(componentsSrcRoot, rel);
    if (!existsSync(abs)) continue;
    const propsBlock = extractAstroPropsBlock(abs);
    if (!propsBlock) continue;
    const symbol = basename(rel, ".astro");
    propBlocks.push(`// ${symbol}.astro\n${propsBlock}`);
  }

  if (propBlocks.length > 0) {
    const combinedProps = propBlocks.join("\n\n");
    const localTypes = new Map(sharedTypeDefs);
    for (const rel of item.files.filter((f) => f.endsWith(".ts"))) {
      for (const [typeName, def] of extractExportedTypes(resolve(componentsSrcRoot, rel))) {
        localTypes.set(typeName, def);
      }
    }
    const referencedTypes: string[] = [];
    for (const [typeName, def] of localTypes) {
      if (new RegExp(`\\b${typeName}\\b`).test(combinedProps)) {
        referencedTypes.push(def);
      }
    }
    const tsBody = [...referencedTypes, combinedProps].join("\n\n");
    lines.push("", "```ts", tsBody, "```");
  }

  return lines.join("\n");
}

/** Compile a single docs content collection entry into clean, self-contained Markdown. */
export function compileDocToMarkdown(entry: CollectionEntry<"docs">): string {
  const mdxPath = resolve(contentDocsRoot, `${entry.id}.mdx`);
  const body = entry.body ?? "";
  const tree = unified().use(remarkParse).use(remarkGfm).use(remarkMdx).parse(body) as Root;

  const rawImports = new Map<string, string>();
  const compiledChildren: RootContent[] = [];

  for (const rawNode of tree.children) {
    const node = rawNode as unknown as MdxNode;

    if (node.type === "mdxjsEsm") {
      for (const stmt of node.data?.estree?.body ?? []) {
        if (
          stmt.type === "ImportDeclaration" &&
          typeof stmt.source?.value === "string" &&
          stmt.source.value.endsWith("?raw")
        ) {
          const def = stmt.specifiers?.find((s) => s.type === "ImportDefaultSpecifier");
          if (def?.local?.name) {
            const rel = stmt.source.value.slice(0, -"?raw".length);
            rawImports.set(def.local.name, resolve(dirname(mdxPath), rel));
          }
        }
      }
      continue;
    }

    if (node.type === "mdxFlowExpression") {
      // MDX comments like {/* ... */} have empty value; drop them cleanly.
      if (!node.value?.trim() || /^\/\*[\s\S]*\*\/$/.test(node.value.trim())) continue;
      throw new Error(`markdown compiler: unsupported MDX expression in ${entry.id}.mdx`);
    }

    if (node.type === "mdxJsxFlowElement") {
      if (node.name === "Demo") {
        const hideCode = getAttr(node.attributes, "hideCode");
        if (hideCode) continue;
        const srcAttr = getAttr(node.attributes, "source");
        if (srcAttr?.kind !== "identifier" || !rawImports.has(srcAttr.name)) {
          throw new Error(`markdown compiler: <Demo> missing ?raw source binding in ${entry.id}.mdx`);
        }
        const demoFile = rawImports.get(srcAttr.name)!;
        const rawCode = readFileSync(demoFile, "utf8").replace(/^---\s*---\s*/, "").trim();
        compiledChildren.push({
          type: "code",
          lang: "astro",
          value: rawCode,
        });
        continue;
      }

      if (node.name === "Install") {
        const nameAttr = getAttr(node.attributes, "name");
        const name = nameAttr?.kind === "string" ? nameAttr.value : undefined;
        compiledChildren.push(...buildInstallNodes(name));
        continue;
      }

      if (node.name === "CodeBlock") {
        const codeAttr = getAttr(node.attributes, "code");
        const langAttr = getAttr(node.attributes, "lang");
        const titleAttr = getAttr(node.attributes, "title");
        if (titleAttr?.kind === "string") {
          compiledChildren.push({
            type: "paragraph",
            children: [{ type: "inlineCode", value: titleAttr.value }],
          });
        }
        if (codeAttr?.kind === "string") {
          compiledChildren.push({
            type: "code",
            lang: langAttr?.kind === "string" ? langAttr.value : "astro",
            value: codeAttr.value.trim(),
          });
        }
        continue;
      }

      if (node.name === "Toaster") {
        // Live page-level toaster mount for interactive docs demos, not doc prose.
        continue;
      }

      throw new Error(`markdown compiler: unsupported JSX element <${node.name}> in ${entry.id}.mdx`);
    }

    rewriteInlineMdx(node, `${entry.id}.mdx`);
    compiledChildren.push(rawNode);
  }

  const cleanTree: Root = { type: "root", children: compiledChildren };
  const renderedBody = unified()
    .use(remarkGfm)
    .use(remarkStringify, { bullet: "-", rule: "-", fences: true })
    .stringify(cleanTree)
    .trim();

  const canonicalUrl = `${SITE.url}${canonicalPathForDoc(entry.id)}`;
  const markdownUrl = `${SITE.url}${markdownPathForDoc(entry.id)}`;
  const componentSlug = entry.id.startsWith("components/") ? entry.id.slice("components/".length) : undefined;
  const componentMeta = componentSlug
    ? getComponentRegistryMetadata(componentSlug, `markdown compiler (${entry.id}.mdx)`)
    : undefined;

  const metaLines = [
    `URL: ${canonicalUrl}`,
    `Markdown: ${markdownUrl}`,
    ...(entry.data.status ? [`Status: ${entry.data.status}`] : []),
    ...(componentMeta ? [`Registry: ${componentMeta.registryUrl}`] : []),
  ];

  const sections = [
    `# ${entry.data.title}`,
    `> ${entry.data.description}`,
    metaLines.join(" | "),
    renderedBody,
  ];

  if (componentMeta) {
    const apiSection = buildComponentSourceApiSection(componentMeta.item.name);
    if (apiSection) sections.push(apiSection);
  }

  return `${sections.join("\n\n")}\n`;
}

/** Generate `/llms.txt` following the llmstxt.org specification. */
export function renderLlmsTxt(
  entries: CollectionEntry<"docs">[],
  directoryItems: readonly ComponentDirectoryItem[],
): string {
  const byCanonical = new Map(entries.map((entry) => [canonicalPathForDoc(entry.id), entry]));

  const lines: string[] = [
    `# ${SITE.name}`,
    "",
    `> ${SITE.description}`,
    "",
    `Eris UI components are plain \`.astro\` files backed by Zag.js state machines and Tailwind CSS v4. Install them into your project with the CLI (\`${cliCommand("init")}\`, \`${cliCommand("add <component>")}\`), or fetch component source files directly from the shadcn-compatible JSON registry.`,
    "",
    `Every docs page is available as clean Markdown at its \`.md\` URL or by requesting the canonical page with \`Accept: text/markdown\`. For a single concatenated corpus of all documentation, fetch [${SITE.url}/llms-full.txt](${SITE.url}/llms-full.txt).`,
    "",
  ];

  for (const group of docsNav) {
    lines.push(`## ${group.title}`, "");
    if (group.href === COMPONENTS_DIRECTORY_PATH) {
      const dirMdUrl = `${SITE.url}${markdownPathForPathname(group.href)}`;
      lines.push(
        `- [${COMPONENTS_DIRECTORY_TITLE}](${dirMdUrl}): ${componentsDirectoryDescription(directoryItems.length)}`,
      );
    }
    for (const item of group.items) {
      const entry = byCanonical.get(item.href);
      if (!entry) continue;
      const mdUrl = `${SITE.url}${markdownPathForDoc(entry.id)}`;
      const componentName = entry.id.startsWith("components/") ? entry.id.slice("components/".length) : undefined;
      const meta = componentName ? getComponentRegistryMetadata(componentName, "llms.txt") : undefined;
      const suffix = meta ? ` (CLI: \`${meta.cli}\`, Registry: ${meta.registryUrl})` : "";
      lines.push(`- [${entry.data.title}](${mdUrl}): ${entry.data.description}${suffix}`);
    }
    lines.push("");
  }

  lines.push(
    "## Optional",
    "",
    `- [Full documentation (single file)](${SITE.url}/llms-full.txt): All Eris UI guides and component docs compiled into one Markdown file.`,
    `- [Component registry index](${SITE.url}/r/registry.json): Machine-readable shadcn-compatible manifest of every component, file list and dependency.`,
    `- [Sitemap](${SITE.url}/sitemap-index.xml): Canonical HTML URLs and last-modified timestamps.`,
    `- [GitHub repository](${LINKS.github}): Source code, issues and releases.`,
    "",
  );

  return lines.join("\n");
}

/** Generate `/llms-full.txt` containing every docs page compiled in nav order. */
export function renderLlmsFullTxt(
  entries: CollectionEntry<"docs">[],
  directoryItems: readonly ComponentDirectoryItem[],
): string {
  const header = [
    `# ${SITE.name} — Full Documentation`,
    "",
    `> ${SITE.description}`,
    "",
    `Index: ${SITE.url}/llms.txt | Registry: ${SITE.url}/r/registry.json | Site: ${SITE.url}/`,
  ].join("\n");

  const docs = [
    ...entries.map((entry) => ({
      href: canonicalPathForDoc(entry.id),
      sortKey: entry.id,
      markdown: compileDocToMarkdown(entry).trim(),
    })),
    {
      href: COMPONENTS_DIRECTORY_PATH,
      sortKey: "components",
      markdown: renderComponentsDirectoryMarkdown(directoryItems).trim(),
    },
  ];

  const rank = (href: string) => {
    const i = docsNavOrder.indexOf(href);
    return i === -1 ? docsNavOrder.length : i;
  };
  docs.sort((a, b) => rank(a.href) - rank(b.href) || a.sortKey.localeCompare(b.sortKey));

  const body = docs.map((doc) => doc.markdown).join("\n\n---\n\n");
  return `${header}\n\n---\n\n${body}\n`;
}

/** Estimate token count (~4 chars/token) for HTTP header hints and audits. */
export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
