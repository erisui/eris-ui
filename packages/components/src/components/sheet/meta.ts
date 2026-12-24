import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "sheet",
  type: "registry:ui",
  title: "Sheet",
  description:
    "Modal panel that slides in from an edge of the screen, for mobile menus, filters and details.",
  dependencies: ["@zag-js/drawer", "@zag-js/vanilla"],
  registryDependencies: ["eris-core", "button"],
  files: [
    "components/sheet/Sheet.astro",
    "components/sheet/SheetTrigger.astro",
    "components/sheet/SheetContent.astro",
    "components/sheet/SheetTitle.astro",
    "components/sheet/SheetDescription.astro",
    "components/sheet/SheetClose.astro",
    "components/sheet/sheet.ts",
  ],
  status: "beta",
} satisfies RegistryMeta;
