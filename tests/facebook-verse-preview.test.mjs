import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const previewPage = new URL("../facebook-verse-preview.html", import.meta.url);

test("Production Facebook caption preview loads the current payload and existing site image", async () => {
  const html = await readFile(previewPage, "utf8");

  assert.match(html, /https:\/\/bibleforall\.ca/);
  assert.match(html, /\.netlify\/functions\/daily-verse-json\?lang=en/);
  assert.match(html, /verse\.imageUrl/);
  assert.match(html, /Production caption preview/);
  assert.match(html, /intro\.startsWith\(`\$\{verse\.reference\} — `\)/);
  assert.doesNotMatch(html, /graph\.facebook\.com|access_token|FACEBOOK_PAGE_ACCESS_TOKEN/i);
});

test("Production Facebook caption preview expands the verse and reflection accessibly", async () => {
  const html = await readFile(previewPage, "utf8");

  assert.match(html, /aria-expanded="false" aria-controls="expanded-copy"/);
  assert.match(html, /expandedCopy\.hidden = !expanded/);
  assert.match(html, /id="full-verse"/);
  assert.match(html, /id="reflection"/);
  assert.match(html, /document\.getElementById\("full-verse"\)\.textContent = verse\.text/);
});
