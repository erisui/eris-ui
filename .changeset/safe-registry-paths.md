---
"eris-ui": patch
---

Refuse registry files that would land outside the project, dependency names that are not plain npm packages, and malformed registry items or `eris.json`. Registry requests now give up after 15 seconds instead of hanging.
