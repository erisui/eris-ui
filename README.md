# Eris UI

Accessible UI components you can drop into any Astro project. Plain `.astro` files, behaviour from [Zag](https://zagjs.com) state machines, styled with Tailwind v4. **No framework islands.**

[Documentation](https://erisui.dev/docs/) · [Installation](https://erisui.dev/docs/installation/) · [Components](https://erisui.dev/docs/components/) · [Live Dialog demo](https://erisui.dev/docs/components/dialog/)

<a href="https://erisui.dev/">
  <img src="./.github/assets/readme-hero.png" alt="Eris UI components: Button, Tabs, Kbd, Dialog, Accordion, Switch, Checkbox, Popover, Tooltip and Snippet" width="100%">
</a>

> **Beta.** Component markup and props may change before 1.0. Components you add are copied into your project, so they only change if you add them again, and `eris-ui diff` shows what changed upstream.

## Quick start

Requires Astro 5.2+ and Node 22+. Works with npm, pnpm, yarn and bun.

```sh
npx eris-ui@latest init
npx eris-ui@latest add dialog
```

Import the stylesheet in your layout (see the [installation guide](https://erisui.dev/docs/installation/)), then use the component directly in any `.astro` file — no `client:load`, no framework runtime:

```astro
---
import Dialog from "@/components/ui/dialog/Dialog.astro";
import DialogTrigger from "@/components/ui/dialog/DialogTrigger.astro";
import DialogContent from "@/components/ui/dialog/DialogContent.astro";
import DialogTitle from "@/components/ui/dialog/DialogTitle.astro";
import DialogDescription from "@/components/ui/dialog/DialogDescription.astro";
import DialogClose from "@/components/ui/dialog/DialogClose.astro";
---

<Dialog>
  <DialogTrigger>Open dialog</DialogTrigger>
  <DialogContent>
    <DialogTitle>Create project</DialogTitle>
    <DialogDescription>Focus stays inside until you close this.</DialogDescription>
    <div class="flex justify-end gap-2">
      <DialogClose>Cancel</DialogClose>
      <DialogClose variant="primary">Create</DialogClose>
    </div>
  </DialogContent>
</Dialog>
```

Check upstream changes anytime without overwriting your edits:

```sh
npx eris-ui@latest diff dialog
```

## Why Eris UI

- **No framework islands.** Components are plain `.astro` markup. The interactive ones add a small script that starts a Zag state machine, and Astro bundles it once per page, with no React, Vue or Svelte runtime.
- **You own the code.** The CLI copies `.astro` and `.ts` files into `src/components/ui`, like shadcn/ui, so you can edit markup and Tailwind v4 styles freely.
- **Works with Astro view transitions.** Components clean up on `astro:before-swap` and remount on `astro:page-load`, so listeners and state never leak across navigations.
- **Tested in a real browser.** Every component follows WAI-ARIA patterns and runs Playwright and axe checks on every pull request. Button, Dialog, Heatmap, Menu, Select, Tabs and Tooltip have also been checked by hand with VoiceOver.

## Components

| Component                                                        | Description                                                                         |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [Accordion](https://erisui.dev/docs/components/accordion/)       | Stacked sections that expand and collapse, one or several at a time.                |
| [Avatar](https://erisui.dev/docs/components/avatar/)             | Shows a photo, initials or a Winkfold face.                                         |
| [Avatar Stack](https://erisui.dev/docs/components/avatar-stack/) | Overlaps avatars and lets you reveal the rest of the group.                         |
| [Button](https://erisui.dev/docs/components/button/)             | A pill button with five variants and four sizes.                                    |
| [Button Group](https://erisui.dev/docs/components/button-group/) | Joins related buttons into one pill and names them as a group for screen readers.   |
| [Checkbox](https://erisui.dev/docs/components/checkbox/)         | A box that is checked, unchecked or mixed, and submits with forms.                  |
| [Combobox](https://erisui.dev/docs/components/combobox/)         | An editable select that filters options as you type and submits the chosen value.   |
| [Date Picker](https://erisui.dev/docs/components/date-picker/)   | Choose a date or range and submit each date as YYYY-MM-DD.                          |
| [Dialog](https://erisui.dev/docs/components/dialog/)             | A modal window that traps focus until it closes.                                    |
| [Heatmap](https://erisui.dev/docs/components/heatmap/)           | A grid of small squares, each shaded by its value, such as activity per day.        |
| [Input](https://erisui.dev/docs/components/input/)               | A text field with its label, hint and error wired up for screen readers.            |
| [Kbd](https://erisui.dev/docs/components/kbd/)                   | A key or shortcut drawn as a keycap.                                                |
| [Menu](https://erisui.dev/docs/components/menu/)                 | A dropdown list of actions, links and options.                                      |
| [Popover](https://erisui.dev/docs/components/popover/)           | A floating panel that opens next to its trigger.                                    |
| [Radio Group](https://erisui.dev/docs/components/radio-group/)   | A set of options where one can be checked, and the form sends its value.            |
| [Select](https://erisui.dev/docs/components/select/)             | A styled list of options that submits with forms like a native select.              |
| [Sheet](https://erisui.dev/docs/components/sheet/)               | A modal panel that slides in from an edge of the screen, such as a mobile menu.     |
| [Snippet](https://erisui.dev/docs/components/snippet/)           | A shell command with an icon copy button that confirms the copy.                    |
| [Switch](https://erisui.dev/docs/components/switch/)             | An on and off toggle that submits with forms like a checkbox.                       |
| [Tabs](https://erisui.dev/docs/components/tabs/)                 | Panels of content shown one at a time, with arrow-key navigation.                   |
| [Textarea](https://erisui.dev/docs/components/textarea/)         | A multi-line text field with its label, hint and error wired up for screen readers. |
| [Toast](https://erisui.dev/docs/components/toast/)               | Brief notifications that stack in a corner, with actions and a focus shortcut.      |
| [Tooltip](https://erisui.dev/docs/components/tooltip/)           | A short hint shown when an element is hovered or focused.                           |

## Contributing

Bug reports (especially keyboard or screen reader issues), component requests and pull requests are welcome. Read the [contributing guide](./CONTRIBUTING.md) before opening a PR.

## License

Licensed under the [MIT license](./LICENSE).
