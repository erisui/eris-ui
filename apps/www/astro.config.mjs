// @ts-check
import { execFileSync } from "node:child_process";
import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { CODE_THEMES, SITE } from "./src/const.ts";

const components = fileURLToPath(new URL("../../packages/components/src", import.meta.url));
const wwwRoot = fileURLToPath(new URL(".", import.meta.url));
const buildDate = new Date().toISOString();

/**
 * Source file in apps/www for a built sitemap URL, used to read its git last-modified date.
 * @param {string} url
 * @returns {string | undefined}
 */
function sourceFileForUrl(url) {
  const pathname = new URL(url).pathname.replace(/^\/|\/$/g, "");
  if (!pathname) return "src/pages/index.astro";
  if (pathname === "docs") return "src/content/docs/index.mdx";
  if (pathname === "docs/components") return "src/pages/docs/components/index.astro";
  if (pathname.startsWith("docs/")) return `src/content/${pathname}.mdx`;
  return undefined;
}

/**
 * Last commit date of every file under apps/www/src, newest first, from one `git log` pass.
 * Empty when git or the history is missing, so every page falls back to the build date.
 * @type {Map<string, string>}
 */
const lastMods = new Map();
try {
  const log = execFileSync(
    "git",
    ["log", "--date-order", "--format=%x00%cI", "--name-only", "--relative", "--", "src"],
    {
      cwd: wwwRoot,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
  for (const commit of log.split("\0").slice(1)) {
    const [date, ...files] = commit.split("\n");
    for (const file of files) if (file && !lastMods.has(file)) lastMods.set(file, date);
  }
} catch {}

/**
 * @param {string | undefined} file
 * @returns {string}
 */
function gitLastMod(file) {
  return (file && lastMods.get(file)) || buildDate;
}

export default defineConfig({
  site: SITE.url,
  trailingSlash: "always",
  build: { format: "directory" },
  // The sitemap lists every built page; the 404 page is not one to index.
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !page.endsWith("/404/") && !page.endsWith("/404.html"),
      serialize(item) {
        return { ...item, lastmod: gitLastMod(sourceFileForUrl(item.url)) };
      },
    }),
  ],
  markdown: {
    shikiConfig: { themes: CODE_THEMES, defaultColor: "dark" },
  },
  vite: {
    plugins: [tailwindcss()],
    // Scan the component sources up front so dev does not re-bundle mid-load.
    optimizeDeps: { entries: ["src/**/*.astro", `${components}/**/*.ts`] },
    resolve: {
      // Demos import components the way a user project does after `eris-ui add`.
      alias: {
        "@/lib/eris": `${components}/lib/eris`,
        "@/components/ui": `${components}/components`,
        "@eris/registry": `${components}/registry.ts`,
      },
    },
  },
});
