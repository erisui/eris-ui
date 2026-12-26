import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "avatar-stack",
  type: "registry:ui",
  title: "Avatar Stack",
  description: "Overlaps avatars and lets you expand the group to see everyone.",
  dependencies: ["@winkfold/avatars"],
  registryDependencies: ["eris-core", "avatar", "tooltip"],
  files: ["components/avatar-stack/AvatarStack.astro"],
  status: "beta",
} satisfies RegistryMeta;
