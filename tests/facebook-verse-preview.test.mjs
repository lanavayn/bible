import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const previewPage = new URL("../facebook-verse-preview.html", import.meta.url);

test("Production Facebook caption preview loads the current payload and Daily Verse banner", async () => {
  const html = await readFile(previewPage, "utf8");

  assert.match(html, /https:\/\/bibleforall\.ca/);
  assert.match(html, /\.netlify\/functions\/daily-verse-json\?lang=en/);
  assert.match(html, /daily-verse-banner-1200x240\.jpg/);
  assert.match(html, /width="1200" height="240"/);
  assert.match(html, /aspect-ratio: 5 \/ 1/);
  assert.match(html, /Production caption preview · Daily Verse banner/);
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
