import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { compileDocToMarkdown } from "../lib/markdown";

export const GET: APIRoute = async () => {
  const entries = await getCollection("docs");
  const index = entries.find((entry) => entry.id === "index");
  if (!index) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(compileDocToMarkdown(index), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
