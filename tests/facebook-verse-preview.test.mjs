import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const previewPage = new URL("../facebook-verse-preview.html", import.meta.url);

test("UAT Facebook preview uses the live UAT verse payload and 1200x240 banner", async () => {
  const html = await readFile(previewPage, "utf8");

  assert.match(html, /https:\/\/bible-uat\.netlify\.app/);
  assert.match(html, /\.netlify\/functions\/daily-verse-json\?lang=en/);
  assert.match(html, /daily-verse-banner-1200x240\.jpg/);
  assert.match(html, /width="1200" height="240"/);
  assert.match(html, /aspect-ratio: 5 \/ 1/);
  assert.match(html, /Bible for All\.ca/);
  assert.match(html, /UAT preview · not published/);
  assert.match(html, /intro\.startsWith\(`\$\{verse\.reference\} — `\)/);
  assert.doesNotMatch(html, /Daily Verse —|Verse of the Day —|Стих дня —/);
});

test("UAT Facebook preview reveals full verse and reflection with an accessible See more control", async () => {
  const html = await readFile(previewPage, "utf8");

  assert.match(html, /aria-expanded="false" aria-controls="expanded-copy"/);
  assert.match(html, /expandedCopy\.hidden = !expanded/);
  assert.match(html, /moreButton\.textContent = expanded \? "See less" : "See more"/);
  assert.match(html, /id="full-verse"/);
  assert.match(html, /id="reflection"/);
  assert.match(html, /document\.getElementById\("full-verse"\)\.textContent = verse\.text/);
});

test("UAT Facebook preview does not call Facebook or reference Production", async () => {
  const html = await readFile(previewPage, "utf8");

  assert.doesNotMatch(html, /graph\.facebook\.com|access_token|FACEBOOK_PAGE_ACCESS_TOKEN/i);
  assert.doesNotMatch(html, /https:\/\/bibleforall\.ca/i);
});
