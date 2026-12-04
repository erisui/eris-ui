import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "input",
  type: "registry:ui",
  title: "Input",
  description:
    "Text field with its label, hint and error linked for screen readers. No script, so it works before JavaScript loads.",
  registryDependencies: ["eris-core"],
  files: ["components/input/Input.astro"],
  status: "beta",
} satisfies RegistryMeta;
