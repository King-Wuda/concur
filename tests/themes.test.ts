import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { DEFAULT_THEME, isTheme, THEMES, themeOf } from "@/lib/themes";

test("every theme but the default has its own colours in the stylesheet", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  for (const theme of THEMES) {
    if (theme.id === DEFAULT_THEME) continue;
    assert.ok(css.includes(`:root[data-theme="${theme.id}"]`), theme.id);
  }
  // The default is the plain :root, with the same accent as its swatch.
  assert.ok(css.includes(`--accent: ${themeOf(DEFAULT_THEME).accent};`));
});

test("only known themes are accepted; anything else falls back to gold", () => {
  assert.equal(isTheme("crimson"), true);
  assert.equal(isTheme("dark"), false);
  assert.equal(isTheme(undefined), false);
  assert.equal(themeOf("nonsense").id, "gold");
});
