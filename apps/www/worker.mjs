/**
 * Edge content negotiation and discovery headers for erisui.dev.
 *
 * Serves pre-built static Markdown from ASSETS when a request prefers `text/markdown`,
 * normalises `Content-Type` and `Link` headers on direct `.md` requests, and advertises
 * Markdown alternates + `/llms.txt` on HTML responses. Zero external dependencies so
 * CI's deploy job can bundle it without `pnpm install`.
 */

/**
 * Browser security headers sent on every response. Must match the `/*` block in public/_headers,
 * which covers assets served without the worker (tests/site.spec.ts checks they agree).
 * Inline scripts (theme init, analytics loader, small Astro module scripts that differ per page) need
 * 'unsafe-inline'; the analytics beacon loads from static.cloudflareinsights.com and reports to
 * cloudflareinsights.com.
 */
export const SECURITY_HEADERS = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self' https://cloudflareinsights.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

/** Copy a response and set the security headers on it (set, not append, so a header already on the asset is not doubled). */
function withSecurityHeaders(res) {
  const out = new Response(res.body, res);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) out.headers.set(name, value);
  return out;
}

/** Return true when the HTTP `Accept` header explicitly asks for Markdown at least as strongly as HTML. */
export function prefersMarkdown(acceptHeader) {
  if (!acceptHeader) return false;
  let mdQ = -1;
  let htmlQ = -1;

  for (const part of acceptHeader.split(",")) {
    const [rawType, ...params] = part.trim().split(";");
    const type = rawType.trim().toLowerCase();
    let q = 1;
    for (const param of params) {
      const [key, value] = param.trim().split("=");
      if (key?.trim().toLowerCase() === "q" && value !== undefined) {
        const parsed = Number.parseFloat(value.trim());
        if (!Number.isNaN(parsed)) q = parsed;
      }
    }
    if (type === "text/markdown" || type === "text/x-markdown") mdQ = Math.max(mdQ, q);
    if (type === "text/html") htmlQ = Math.max(htmlQ, q);
  }

  return mdQ > 0 && mdQ >= htmlQ;
}

/** Map an HTML route pathname to its pre-built static Markdown asset pathname. */
export function markdownPathFor(pathname) {
  if (pathname === "/" || pathname === "/index.html") return "/llms.txt";
  if (pathname === "/docs" || pathname === "/docs/") return "/docs/index.md";
  if (pathname.startsWith("/docs/") && !pathname.endsWith(".md")) {
    return `${pathname.replace(/\/+$/, "")}.md`;
  }
  return null;
}

/** Map a direct `.md` pathname back to its canonical HTML pathname. */
export function canonicalPathForMarkdown(pathname) {
  if (pathname === "/docs.md" || pathname === "/docs/index.md") return "/docs/";
  if (pathname.startsWith("/docs/") && pathname.endsWith(".md")) {
    return `${pathname.slice(0, -".md".length)}/`;
  }
  return "/";
}

function estimateTokenHeader(headers) {
  const len = Number.parseInt(headers.get("Content-Length") ?? "", 10);
  if (!Number.isFinite(len) || len <= 0) return null;
  return String(Math.max(1, Math.ceil(len / 4)));
}

function appendVaryAccept(headers) {
  const existing = headers.get("Vary");
  if (!existing) {
    headers.set("Vary", "Accept");
    return;
  }
  const tokens = existing.split(",").map((t) => t.trim().toLowerCase());
  if (!tokens.includes("accept")) headers.append("Vary", "Accept");
}

async function handle(request, env) {
  const url = new URL(request.url);
  const method = request.method;
  const isRead = method === "GET" || method === "HEAD";

  // Direct .md fetches: guarantee single clean Content-Type and canonical Link header.
  if (isRead && url.pathname.endsWith(".md")) {
    const res = await env.ASSETS.fetch(request);
    if (!res.ok) return res;
    const headers = new Headers(res.headers);
    headers.set("Content-Type", "text/markdown; charset=utf-8");
    const canonical = canonicalPathForMarkdown(url.pathname);
    headers.append("Link", `<${canonical}>; rel="canonical", </llms.txt>; rel="describedby"; type="text/plain"`);
    const tokens = estimateTokenHeader(headers);
    if (tokens) headers.set("x-markdown-tokens", tokens);
    return new Response(res.body, { status: res.status, headers });
  }

  // Content negotiation: serve pre-built Markdown when requested via `Accept: text/markdown`.
  if (isRead && prefersMarkdown(request.headers.get("Accept") ?? "")) {
    const mdPath = markdownPathFor(url.pathname);
    if (mdPath) {
      const assetReq = new Request(new URL(mdPath, url.origin), { method });
      const mdRes = await env.ASSETS.fetch(assetReq);
      if (mdRes.ok) {
        const headers = new Headers(mdRes.headers);
        headers.set("Content-Type", "text/markdown; charset=utf-8");
        appendVaryAccept(headers);
        const isHome = url.pathname === "/" || url.pathname === "/index.html";
        const canonical = isHome ? "/" : `${url.pathname.replace(/\/+$/, "")}/`;
        headers.append("Link", `<${canonical}>; rel="canonical", </llms.txt>; rel="describedby"; type="text/plain"`);
        const tokens = estimateTokenHeader(headers);
        if (tokens) headers.set("x-markdown-tokens", tokens);
        return new Response(mdRes.body, { status: mdRes.status, headers });
      }
    }
  }

  // Standard browser/HTML response: add Vary + Link discovery headers.
  const res = await env.ASSETS.fetch(request);
  if (isRead && res.ok && res.headers.get("Content-Type")?.includes("text/html")) {
    const mdPath = markdownPathFor(url.pathname);
    if (mdPath) {
      const headers = new Headers(res.headers);
      appendVaryAccept(headers);
      const type = mdPath === "/llms.txt" ? "text/plain" : "text/markdown";
      headers.append(
        "Link",
        `<${mdPath}>; rel="alternate"; type="${type}", </llms.txt>; rel="describedby"; type="text/plain"`,
      );
      return new Response(res.body, { status: res.status, headers });
    }
  }

  return res;
}

export default {
  async fetch(request, env) {
    return withSecurityHeaders(await handle(request, env));
  },
};
