import test from "node:test";
import assert from "node:assert/strict";
import dailyVerseOpenGraph, { config } from "../netlify/edge-functions/daily-verse-open-graph.js";

const html = (title, url, image = "https://bibleforall.ca/og-image.png") => `<!doctype html><html><head>
  <meta property="og:title" content="${title}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${image}">
</head><body>Page</body></html>`;

async function invoke(url, pageHtml, contentType = "text/html; charset=utf-8", method = "GET") {
  let nextCount = 0;
  const response = await dailyVerseOpenGraph(new Request(url, { method }), {
    async next() {
      nextCount += 1;
      return new Response(pageHtml, { headers: { "content-type": contentType, etag: '"original"' } });
    }
  });
  return { response, nextCount };
}

test("Edge Function is mapped only to English and Russian home paths", () => {
  assert.deepEqual(config.path, ["/", "/ru", "/ru/"]);
});

test("daily English URL gets the daily OG title and canonical query while preserving the static image", async () => {
  const input = html("Bible for Everyone — Scripture Explains Scripture", "https://bibleforall.ca/");
  const { response, nextCount } = await invoke("https://bible-uat.netlify.app/?day=67", input);
  const output = await response.text();

  assert.equal(nextCount, 1);
  assert.match(output, /property="og:title" content="Verse of the Day — Scripture Explains Scripture"/);
  assert.match(output, /property="og:url" content="https:\/\/bible-uat\.netlify\.app\/\?day=67"/);
  assert.match(output, /property="og:image" content="https:\/\/bibleforall\.ca\/og-image\.png"/);
  assert.equal(response.headers.get("etag"), null);
});

test("daily Russian URL keeps Russian path and changes only daily OG title and URL", async () => {
  const input = html("Библия для всех — Писание объясняет Писание", "https://bibleforall.ca/ru/");
  const { response } = await invoke("https://bible-uat.netlify.app/ru/?day=91", input);
  const output = await response.text();

  assert.match(output, /property="og:title" content="Verse of the Day — Scripture Explains Scripture"/);
  assert.match(output, /property="og:url" content="https:\/\/bible-uat\.netlify\.app\/ru\/\?day=91"/);
  assert.match(output, /property="og:image" content="https:\/\/bibleforall\.ca\/og-image\.png"/);
  assert.match(output, /<body>Page<\/body>/);
});

test("homepage without a valid daily verse day keeps its existing Open Graph metadata", async () => {
  const input = html("Bible for Everyone — Scripture Explains Scripture", "https://bibleforall.ca/");
  const { response } = await invoke("https://bible-uat.netlify.app/", input);
  assert.equal(await response.text(), input);

  const invalidDay = await invoke("https://bible-uat.netlify.app/?day=abc", input);
  assert.equal(await invalidDay.response.text(), input);
});

test("non-HTML responses and non-GET methods pass through unchanged", async () => {
  const { response } = await invoke("https://bible-uat.netlify.app/?day=67", "not html", "application/json");
  assert.equal(await response.text(), "not html");

  const head = await invoke("https://bible-uat.netlify.app/?day=67", "", "text/html", "HEAD");
  assert.equal(await head.response.text(), "");
});
