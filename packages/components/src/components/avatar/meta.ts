import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "avatar",
  type: "registry:ui",
  title: "Avatar",
  description: "Shows a profile photo with initials or a Winkfold face as the fallback.",
  dependencies: ["@winkfold/avatars"],
  registryDependencies: ["eris-core"],
  files: ["components/avatar/Avatar.astro", "components/avatar/variants.ts"],
  status: "beta",
} satisfies RegistryMeta;
