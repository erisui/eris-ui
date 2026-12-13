import { LINKS, SITE } from "./const";
import { normalizePath } from "./nav";

export interface BreadcrumbItem {
  name: string;
  href: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface JsonLdDocument {
  "@context": "https://schema.org";
  "@graph": Record<string, unknown>[];
}

const LICENSE_URL = "https://opensource.org/licenses/MIT";
const WEBSITE_ID = `${SITE.url}/#website`;

export function toAbsoluteUrl(pathname: string): string {
  return new URL(normalizePath(pathname), SITE.url).href;
}

/** Breadcrumb trail for a docs page, shared between the visible nav and BreadcrumbList JSON-LD. */
export function buildDocsBreadcrumbs(pathname: string, title: string): BreadcrumbItem[] {
  const path = normalizePath(pathname);
  if (path === "/docs/") {
    return [
      { name: "Home", href: "/" },
      { name: "Docs", href: "/docs/" },
    ];
  }
  if (path === "/docs/components/") {
    return [
      { name: "Docs", href: "/docs/" },
      { name: "Components", href: "/docs/components/" },
    ];
  }
  if (path.startsWith("/docs/components/")) {
    return [
      { name: "Docs", href: "/docs/" },
      { name: "Components", href: "/docs/components/" },
      { name: title, href: path },
    ];
  }
  return [
    { name: "Docs", href: "/docs/" },
    { name: title, href: path },
  ];
}

/** Homepage structured data: WebSite, SoftwareSourceCode and FAQPage matching the visible FAQ. */
export function buildHomeJsonLd(faqs: readonly FaqItem[]): JsonLdDocument {
  const homeUrl = `${SITE.url}/`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        name: SITE.name,
        url: homeUrl,
        description: SITE.description,
      },
      {
        "@type": "SoftwareSourceCode",
        "@id": `${SITE.url}/#software`,
        name: SITE.name,
        description: SITE.description,
        url: homeUrl,
        codeRepository: LINKS.github,
        license: LICENSE_URL,
        programmingLanguage: "Astro",
      },
      {
        "@type": "FAQPage",
        "@id": `${SITE.url}/#faq`,
        mainEntity: faqs.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
      },
    ],
  };
}

/** Docs and component page structured data: BreadcrumbList + TechArticle. */
export function buildDocsJsonLd(options: {
  headline: string;
  description: string;
  pathname: string;
  breadcrumbs: readonly BreadcrumbItem[];
}): JsonLdDocument {
  const url = toAbsoluteUrl(options.pathname);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: options.breadcrumbs.map((crumb, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: crumb.name,
          item: toAbsoluteUrl(crumb.href),
        })),
      },
      {
        "@type": "TechArticle",
        headline: options.headline,
        description: options.description,
        url,
        inLanguage: "en",
        isPartOf: { "@id": WEBSITE_ID },
        author: {
          "@type": "Organization",
          name: SITE.name,
          url: `${SITE.url}/`,
        },
        publisher: {
          "@type": "Organization",
          name: SITE.name,
          url: `${SITE.url}/`,
        },
      },
    ],
  };
}

/** Serialise JSON-LD safely for embedding inside a <script type="application/ld+json"> tag. */
export function serializeJsonLd(data: JsonLdDocument): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
