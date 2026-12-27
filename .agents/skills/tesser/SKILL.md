---
name: tesser
description: Run Eris UI's checks, tests, docs site and playground on tesser cloud boxes. Use for any test, typecheck, build, dev server or browser check in eris-ui, or when an eris-* box misbehaves.
---

# tesser

For tesser itself, run `tesser --help`. Both apps are static Astro sites with no env, database or sign-in.

| service           | manifest               | port | what it is                                |
| ----------------- | ---------------------- | ---- | ----------------------------------------- |
| `eris-www`        | `eris-www.toml`        | 4341 | erisui.dev, `apps/www`                    |
| `eris-playground` | `eris-playground.toml` | 4331 | one page per component, `/` is the Dialog |

## Focused checks

```sh
tesser exec -- pnpm check
tesser exec -- 'pnpm build && pnpm --filter playground exec playwright test sheet.spec.ts'
```

Playwright tests the built site, so run `pnpm build` after every edit. If a box has no `node_modules`
or no Chromium, run the two `setup` commands in `default.snapshot.toml` on it.

Do not set `CHROME_PATH` to the box's Chrome. Chrome 159 fails two sheet swipe tests that pass in
Playwright's Chromium, which CI uses.

## Full playground suite

It takes about 7 minutes on one box and 2.5 split in three. Split it across three boxes (`tesser make` adds a workbench,
`tesser ls` lists them) and run the shards at the same time, each in its own tool call:

```sh
tesser exec <box_1> -- 'pnpm build && pnpm --filter playground exec playwright test --shard=1/3'
tesser exec <box_2> -- 'pnpm build && pnpm --filter playground exec playwright test --shard=2/3'
tesser exec <box_3> -- 'pnpm build && pnpm --filter playground exec playwright test --shard=3/3'
```

## Dev servers

`tesser dev eris-www` or `tesser dev eris-playground` prints the URL and the box id. `tesser sync <box>`
ships edits, which hot-reload. Add `--restart` after a dependency or Astro config change.

## Clean up

`tesser rm <box>` for each box you made when the task is done.
