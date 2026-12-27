# AGENTS.md

Notes for anyone, human or agent, changing this repo. [CONTRIBUTING.md](./CONTRIBUTING.md) has the longer version.

## Layout

- `packages/components/src/components/<name>/`: the source of every component (`.astro` parts, one `<name>.ts` for the Zag machine, `meta.ts`).
- `packages/components/src/lib/eris/`: `eris-core`, the mount lifecycle (`mount.ts`) and helpers. `styles/theme.css` holds the tokens.
- `packages/registry-build`: turns component source into the registry JSON in `apps/www/public/r`.
- `packages/cli`: the `eris-ui` CLI (`init`, `add`, `diff`). The only package published to npm.
- `apps/playground`: one page per component. Its Playwright and axe specs are the component tests.
- `apps/www`: erisui.dev. Docs are MDX in `src/content/docs`, demos in `src/demos/<name>`.

Node 22.23.4+ (Astro 7's minimum) and pnpm 10.

## Commands

CI runs these in parallel jobs. Run all of them before opening a PR:

```sh
pnpm check:components   # every component is fully registered (scripts/check-components.mjs)
pnpm check:theme        # tokens, colours, focus ring and reduced motion (scripts/check-theme.mjs)
pnpm check              # astro check and tsc in every package
pnpm build              # registry JSON, CLI, playground and site
pnpm test               # CLI unit tests
pnpm test:e2e           # Playwright and axe on the playground and the site
```

Run `pnpm --filter playground exec playwright install chromium` once first. `pnpm registry` rebuilds only the registry JSON.

To run any of this on a cloud box, see [the tesser skill](./.agents/skills/tesser/SKILL.md).

## Adding a component

Branch `component/<name>` from `main`, then:

```sh
pnpm new:component <name> --parts Item,Trigger   # --no-zag for a static component
pnpm check:components                            # lists what is still missing
```

`new:component` writes the source, playground page, spec, docs page and demo, registers the component in `registry.ts`, the playground nav and the docs nav, and adds its Zag package to `packages/components/package.json`. Replace every `TODO`; `check:components` fails while one is left.

## Rules the scripts enforce

`check:components`:

- `meta.ts` lists every file in the component folder and every `@zag-js/*` package those files import.
- Every element with `data-part="positioner"` has a z-index class, normally `z-(--z-index)`, so overlays stack above the page.
- The spec has an axe test, and a component with a machine has a view-transition test (`Second page` or `leaveAndReturn`).
- The docs page has `title` and `description` frontmatter, `<Install name="<name>" />` and a Parts or Props table.
- Every `<Demo source={x}>` has a matching `import x from "…?raw"`. The Markdown compiler (`apps/www/src/lib/markdown.ts`) inlines that source into `/docs/*.md` and `/llms-full.txt`, and throws when it is missing.

`check:theme`:

- No hard-coded colours in components: no hex, `rgb()`, `hsl()` or `white`/`black` utilities. Use an `--eris-*` token defined in `theme.css`, and give every new colour token a light value.
- No `transition`, `transition-colors` or `transition-all`: they fade the focus ring in. List the properties, e.g. `transition-[color,background-color,border-color]`.
- A line that moves something (`transition-transform`, a transform in `transition-[…]`, `--transition-duration`, `animate-spin`) also carries a `motion-reduce:` variant. A theme keyframe that moves needs a still version under `prefers-reduced-motion: reduce`.

## Conventions the scripts do not check

- A component's script calls `mountAll(name, factory)`. The factory returns a cleanup that unsubscribes, stops the machine and removes every listener it added. `mountAll` runs it on `astro:before-swap` and mounts again on `astro:page-load`.
- Find parts with `part()` and `parts()` from `mount.ts`. A part belongs to its nearest `[data-eris]` root, so nested components keep their own parts. A wrapper around another component's trigger, like Tooltip, sets `data-eris-wrapper` so it does not take that trigger.
- A new playground page or overlay state goes in `STATES` in `apps/playground/tests/theme.spec.ts`, which checks it with axe in both themes.
- Docs MDX can use only `<Demo>`, `<Install>`, `<CodeBlock>` and `<Toaster>` as block elements, and no `{expressions}` except comments. The Markdown compiler throws on anything else.
- A change to what the CLI does needs `pnpm changeset`. Components, the site and the registry do not.
