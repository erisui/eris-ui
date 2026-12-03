import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "textarea",
  type: "registry:ui",
  title: "Textarea",
  description:
    "Multi-line text field with its label, hint and error linked for screen readers. No script, so it works before JavaScript loads.",
  registryDependencies: ["eris-core"],
  files: ["components/textarea/Textarea.astro"],
  status: "beta",
} satisfies RegistryMeta;
