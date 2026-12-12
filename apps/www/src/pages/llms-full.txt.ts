import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { renderLlmsFullTxt } from "../lib/markdown";

export const GET: APIRoute = async () => {
  const entries = await getCollection("docs");
  return new Response(renderLlmsFullTxt(entries), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
