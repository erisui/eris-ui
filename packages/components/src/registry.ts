import type { RegistryMeta } from "./lib/eris/meta";
import button from "./components/button/meta";
import dialog from "./components/dialog/meta";
import tabs from "./components/tabs/meta";
import snippet from "./components/snippet/meta";
import kbd from "./components/kbd/meta";
import accordion from "./components/accordion/meta";
import switchMeta from "./components/switch/meta";
import checkbox from "./components/checkbox/meta";
import popover from "./components/popover/meta";
import tooltip from "./components/tooltip/meta";
import menu from "./components/menu/meta";
import select from "./components/select/meta";
import heatmap from "./components/heatmap/meta";
import input from "./components/input/meta";
import textarea from "./components/textarea/meta";
import radioGroup from "./components/radio-group/meta";
import toast from "./components/toast/meta";
import combobox from "./components/combobox/meta";
import datePicker from "./components/date-picker/meta";
import buttonGroup from "./components/button-group/meta";
import sheet from "./components/sheet/meta";
import avatar from "./components/avatar/meta";
import avatarStack from "./components/avatar-stack/meta";

/** Every free registry item. Input to packages/registry-build. */
export const core: RegistryMeta = {
  name: "eris-core",
  type: "registry:lib",
  title: "Eris core",
  description: "Mount lifecycle, part helpers, cn(), field ids and the theme.",
  dependencies: ["clsx", "tailwind-merge"],
  files: [
    "lib/eris/mount.ts",
    "lib/eris/utils.ts",
    "lib/eris/positioning.ts",
    "lib/eris/field.ts",
    "styles/theme.css",
  ],
  status: "beta",
};

export const registry: RegistryMeta[] = [
  core,
  button,
  dialog,
  tabs,
  snippet,
  kbd,
  accordion,
  switchMeta,
  checkbox,
  popover,
  tooltip,
  menu,
  select,
  heatmap,
  input,
  textarea,
  radioGroup,
  toast,
  combobox,
  datePicker,
  buttonGroup,
  sheet,
  avatar,
  avatarStack,
];
