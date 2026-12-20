import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const previewPage = new URL("../facebook-verse-preview-ru.html", import.meta.url);

test("Russian Production Facebook preview loads the Russian verse and matching banner", async () => {
  const html = await readFile(previewPage, "utf8");
  assert.match(html, /lang="ru"/);
  assert.match(html, /https:\/\/bibleforall\.ca/);
  assert.match(html, /daily-verse-json\?lang=ru/);
  assert.match(html, /daily-verse-banner-ru-1200x240\.jpg/);
  assert.match(html, /width="1200" height="240"/);
  assert.match(html, /Библия для всех - Bible for All\.ca/);
});

test("Russian UAT preview shows the reference intro and link before expandable verse and reflection", async () => {
  const html = await readFile(previewPage, "utf8");
  assert.match(html, /intro\.startsWith\(`\$\{verse\.reference\} — `\)/);
  assert.match(html, /introAndLink\[1\]/);
  assert.match(html, /id="full-verse"/);
  assert.match(html, /id="reflection"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-controls="expanded-copy"/);
});

test("Russian Production preview is read-only and does not call Facebook or UAT", async () => {
  const html = await readFile(previewPage, "utf8");
  assert.match(html, /не опубликован/);
  assert.match(html, /не обращается к Facebook API/);
  assert.doesNotMatch(html, /graph\.facebook\.com|facebook\.com\/v\d/);
  assert.doesNotMatch(html, /https:\/\/bible-uat\.netlify\.app/);
});
