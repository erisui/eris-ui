import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "combobox",
  type: "registry:ui",
  title: "Combobox",
  description:
    "Editable select that filters options as you type, with keyboard navigation, empty state and a hidden input so it submits the chosen value with forms.",
  dependencies: ["@zag-js/combobox", "@zag-js/vanilla"],
  registryDependencies: ["eris-core"],
  files: [
    "components/combobox/Combobox.astro",
    "components/combobox/ComboboxLabel.astro",
    "components/combobox/ComboboxInput.astro",
    "components/combobox/ComboboxContent.astro",
    "components/combobox/ComboboxItem.astro",
    "components/combobox/ComboboxGroup.astro",
    "components/combobox/ComboboxEmpty.astro",
    "components/combobox/combobox.ts",
  ],
  status: "beta",
} satisfies RegistryMeta;
