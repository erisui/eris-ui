export interface NavItem {
  href: string;
  label: string;
}

export const docsNav: { title: string; items: NavItem[] }[] = [
  {
    title: "Getting started",
    items: [
      { href: "/docs/", label: "Introduction" },
      { href: "/docs/installation/", label: "Installation" },
      { href: "/docs/theming/", label: "Theming" },
    ],
  },
  {
    title: "Components",
    items: [
      { href: "/docs/components/accordion/", label: "Accordion" },
      { href: "/docs/components/button/", label: "Button" },
      { href: "/docs/components/checkbox/", label: "Checkbox" },
      { href: "/docs/components/combobox/", label: "Combobox" },
      { href: "/docs/components/dialog/", label: "Dialog" },
      { href: "/docs/components/heatmap/", label: "Heatmap" },
      { href: "/docs/components/input/", label: "Input" },
      { href: "/docs/components/kbd/", label: "Kbd" },
      { href: "/docs/components/menu/", label: "Menu" },
      { href: "/docs/components/popover/", label: "Popover" },
      { href: "/docs/components/radio-group/", label: "Radio Group" },
      { href: "/docs/components/select/", label: "Select" },
      { href: "/docs/components/snippet/", label: "Snippet" },
      { href: "/docs/components/switch/", label: "Switch" },
      { href: "/docs/components/tabs/", label: "Tabs" },
      { href: "/docs/components/textarea/", label: "Textarea" },
      { href: "/docs/components/toast/", label: "Toast" },
      { href: "/docs/components/tooltip/", label: "Tooltip" },
    ],
  },
];

/** Normalise a pathname to always end with a trailing slash, matching Astro's directory URLs. */
export function normalizePath(pathname: string): string {
  return pathname.endsWith("/") ? pathname : `${pathname}/`;
}
