import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "button-group",
  type: "registry:ui",
  title: "Button Group",
  description: "Joins related buttons into one pill and names them as a group for screen readers.",
  registryDependencies: ["eris-core", "button"],
  files: ["components/button-group/ButtonGroup.astro"],
  status: "beta",
} satisfies RegistryMeta;
