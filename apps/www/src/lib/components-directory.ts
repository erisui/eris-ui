import type { CollectionEntry } from "astro:content";
import { canonicalPathForDoc, markdownPathForDoc, sortDocsEntries } from "./markdown";

export interface ComponentDirectoryItem {
  slug: string;
  href: string;
  markdownHref: string;
  title: string;
  description: string;
  searchText: string;
}

/**
 * Load all component docs from the Astro content collection, ordered to match
 * `docsNav` with any unlisted component docs appended alphabetically.
 */
export function getComponentDirectoryItems(docs: CollectionEntry<"docs">[]): ComponentDirectoryItem[] {
  const entries = docs.filter((entry) => entry.id.startsWith("components/"));

  return sortDocsEntries(entries).map((entry) => {
    const slug = entry.id.slice("components/".length);
    const title = entry.data.title;
    const description = entry.data.description;
    return {
      slug,
      href: canonicalPathForDoc(entry.id),
      markdownHref: markdownPathForDoc(entry.id),
      title,
      description,
      searchText: `${title} ${slug} ${slug.replace(/-/g, " ")} ${description}`.toLowerCase(),
    };
  });
}
