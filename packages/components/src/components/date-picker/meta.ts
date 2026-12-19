import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "date-picker",
  type: "registry:ui",
  title: "Date Picker",
  description: "Choose a date or range with the arrow keys and press Enter to select it.",
  dependencies: ["@internationalized/date", "@zag-js/date-picker", "@zag-js/vanilla"],
  registryDependencies: ["eris-core"],
  files: ["components/date-picker/DatePicker.astro", "components/date-picker/date-picker.ts"],
  status: "beta",
} satisfies RegistryMeta;
