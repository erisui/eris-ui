import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "radio-group",
  type: "registry:ui",
  title: "Radio Group",
  description:
    "A set of options where one can be chosen, built on real radio inputs so arrow keys move the choice and the form sends it.",
  dependencies: ["@zag-js/radio-group", "@zag-js/vanilla"],
  registryDependencies: ["eris-core"],
  files: [
    "components/radio-group/RadioGroup.astro",
    "components/radio-group/RadioGroupItem.astro",
    "components/radio-group/radio-group.ts",
  ],
  status: "beta",
} satisfies RegistryMeta;
