import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { getComponentDirectoryItems } from "../lib/components-directory";
import { renderLlmsFullTxt } from "../lib/markdown";

export const GET: APIRoute = async () => {
  const entries = await getCollection("docs");
  const components = getComponentDirectoryItems(entries);
  return new Response(renderLlmsFullTxt(entries, components), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
