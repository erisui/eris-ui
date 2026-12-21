import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addThemeImport } from "../src/files.ts";
import { RegistryError, fetchItem } from "../src/registry.ts";

test("missing local registry file reports No component named", async () => {
  const dir = await mkdtemp(join(tmpdir(), "eris-reg-missing-"));
  try {
    await assert.rejects(
      fetchItem(dir, "button", dir),
      (err: unknown) => {
        assert.ok(err instanceof RegistryError);
        assert.equal(err.message, `No component named "button" in ${dir}.`);
        return true;
      },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("malformed local registry JSON throws RegistryError mentioning invalid JSON", async () => {
  const dir = await mkdtemp(join(tmpdir(), "eris-reg-bad-json-"));
  try {
    const file = join(dir, "button.json");
    await writeFile(file, "{ invalid json", "utf8");
    await assert.rejects(
      fetchItem(dir, "button", dir),
      (err: unknown) => {
        assert.ok(err instanceof RegistryError);
        assert.match(err.message, /^Invalid JSON in /);
        assert.ok(err.message.includes(file));
        assert.doesNotMatch(err.message, /No component named/);
        return true;
      },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("non-ENOENT local registry read error surfaces actual error", async () => {
  const dir = await mkdtemp(join(tmpdir(), "eris-reg-isdir-"));
  try {
    await mkdir(join(dir, "button.json"));
    await assert.rejects(
      fetchItem(dir, "button", dir),
      (err: unknown) => {
        assert.ok(err instanceof RegistryError);
        assert.match(err.message, /EISDIR|illegal operation on a directory/i);
        assert.doesNotMatch(err.message, /No component named/);
        return true;
      },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("repairs a misplaced theme import when Tailwind import is absent", () => {
  const css = 'body { color: red; }\n@import "./eris-theme.css";\n';
  const out = addThemeImport(css);
  assert.equal(out, '@import "tailwindcss";\n@import "./eris-theme.css";\nbody { color: red; }\n');
  assert.equal(addThemeImport(out), null);
});

test("repairs a misplaced theme import after @charset when Tailwind import is absent", () => {
  const css = '@charset "utf-8";\nbody { color: red; }\n@import "./eris-theme.css";\n';
  const out = addThemeImport(css);
  assert.equal(out, '@charset "utf-8";\n@import "tailwindcss";\n@import "./eris-theme.css";\nbody { color: red; }\n');
  assert.equal(addThemeImport(out), null);
});
