import type { ComponentDirectoryItem } from "./components-directory";
import { registry } from "@eris/registry";
import { SITE, cliCommand } from "../const";

type RegistryItem = (typeof registry)[number];

export const COMPONENTS_DIRECTORY_PATH = "/docs/components/";
export const COMPONENTS_DIRECTORY_MARKDOWN_PATH = "/docs/components.md";
export const COMPONENTS_DIRECTORY_TITLE = "Components";

export interface ComponentRegistryMetadata {
  item: RegistryItem;
  cli: string;
  registryUrl: string;
}

const registryByName = new Map(registry.map((item) => [item.name, item] as const));

/** Look up a UI component in `@eris/registry` and throw on stale or non-component slugs. */
export function getComponentRegistryMetadata(slug: string, context: string): ComponentRegistryMetadata {
  const item = registryByName.get(slug);
  if (!item || item.type !== "registry:ui") {
    throw new Error(`${context}: component "${slug}" not found in @eris/registry`);
  }
  return {
    item,
    cli: cliCommand(`add ${item.name}`),
    registryUrl: `${SITE.url}/r/${item.name}.json`,
  };
}

/** Shared summary sentence for the `/docs/components/` directory across search and Markdown exports. */
export function componentsDirectoryDescription(count: number): string {
  return `Browse all ${count} accessible Astro UI components in ${SITE.name}.`;
}

/** Plain-text search payload for the `/docs/components/` directory record in `/search.json`. */
export function componentsDirectorySearchText(items: readonly ComponentDirectoryItem[]): string {
  const names = items.map((item) => item.title).join(", ");
  return [componentsDirectoryDescription(items.length), names ? `Directory of all components: ${names}` : ""]
    .filter(Boolean)
    .join(" ");
}

/**
 * Render the `/docs/components/` directory page as clean Markdown.
 * Shared by `/docs/components.md` and `/llms-full.txt`.
 */
export function renderComponentsDirectoryMarkdown(items: readonly ComponentDirectoryItem[]): string {
  const canonicalUrl = `${SITE.url}${COMPONENTS_DIRECTORY_PATH}`;
  const markdownUrl = `${SITE.url}${COMPONENTS_DIRECTORY_MARKDOWN_PATH}`;

  const entries = items.map((item) => {
    const meta = getComponentRegistryMetadata(item.slug, "components directory markdown");
    return `- [${item.title}](${SITE.url}${item.href}): ${item.description} (Markdown: ${SITE.url}${item.markdownHref}, CLI: \`${meta.cli}\`, Registry: ${meta.registryUrl})`;
  });

  return [
    `# ${COMPONENTS_DIRECTORY_TITLE}`,
    "",
    `> ${componentsDirectoryDescription(items.length)}`,
    "",
    `URL: ${canonicalUrl} | Markdown: ${markdownUrl}`,
    "",
    ...entries,
    "",
  ].join("\n");
}
