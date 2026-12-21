# eris-ui

## 0.1.4

### Patch Changes

- d5ed897: Refuse registry files that would land outside the project, dependency names that are not plain npm packages, and malformed registry items or `eris.json`. Registry requests now give up after 15 seconds instead of hanging.

## 0.1.3

### Patch Changes

- bb1317d: Honor `diff --registry` and repeated `init --css` overrides. Detect existing CSS imports without mistaking comments for an active theme or adding Tailwind twice.

## 0.1.2

### Patch Changes

- d3fdf6c: Add npm keywords so the package is listed on Astro's integrations page under CSS + UI and Accessibility.

## 0.1.1

### Patch Changes

- b1fdca2: Fix `yarn dlx eris-ui init` and `add` in Yarn 1 projects. The CLI no longer passes `yarn dlx`'s Plug'n'Play loader on to the commands it runs, which made `astro add tailwind` and installs fail with "Cannot find module 'pnpapi'".

## 0.1.0

### Minor Changes

- fdc357b: First beta release, published from CI with npm provenance.
