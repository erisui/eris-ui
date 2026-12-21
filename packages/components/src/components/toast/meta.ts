import type { RegistryMeta } from "@/lib/eris/meta";

export default {
  name: "toast",
  type: "registry:ui",
  title: "Toast",
  description:
    "Brief notifications that stack in a corner and pause on hover or focus, with a focus shortcut, optional actions and Escape to dismiss.",
  dependencies: ["@zag-js/toast", "@zag-js/vanilla"],
  registryDependencies: ["eris-core", "button"],
  files: [
    "components/toast/Toaster.astro",
    "components/toast/toast.ts",
    "components/toast/toast-item.ts",
    "components/toast/focus-coordinator.ts",
    "components/toast/zag-adapter.ts",
    "components/toast/hotkey.ts",
    "components/toast/index.ts",
  ],
  status: "beta",
} satisfies RegistryMeta;
