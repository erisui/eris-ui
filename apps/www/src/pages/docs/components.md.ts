import { getCollection } from "astro:content";
import type { APIRoute } from "astro";
import { getComponentDirectoryItems } from "../../lib/components-directory";
import { renderComponentsDirectoryMarkdown } from "../../lib/components-directory-markdown";

export const GET: APIRoute = async () => {
  const components = getComponentDirectoryItems(await getCollection("docs"));
  return new Response(renderComponentsDirectoryMarkdown(components), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
