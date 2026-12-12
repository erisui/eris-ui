import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { renderLlmsTxt } from "../lib/markdown";

export const GET: APIRoute = async () => {
  const entries = await getCollection("docs");
  return new Response(renderLlmsTxt(entries), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
