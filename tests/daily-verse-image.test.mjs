import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import jsonHandler from "../netlify/functions/daily-verse-json.mjs";
import imageHandler from "../netlify/functions/daily-verse-image.mjs";
import imageRenderer from "../netlify/functions/_daily-verse-image-renderer.js";
import core from "../netlify/functions/_daily-verse-notification-core.js";

const { fitVerseText, makeVerseSvg, renderDailyVersePng } = imageRenderer;
const dailyFiles = [
  "daily-1-30.json", "daily-31-60.json", "daily-61-90.json",
  "daily-91-120.json", "daily-121-150.json", "daily-151-180.json"
];
const allVerses = dailyFiles.flatMap(file => {
  const json = JSON.parse(readFileSync(new URL(`../data/daily/${file}`, import.meta.url), "utf8"));
  return json.verses || [];
});

function assertPng(png) {
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1080);
}

async function getImage(day, language) {
  return imageHandler(new Request(`https://uat.example/.netlify/functions/daily-verse-image?day=${day}&lang=${language}`));
}

test("image endpoint returns 1080 square PNG for short, medium, and long verses in both languages", async () => {
  const examples = [
    [84, "en"], [58, "en"], [50, "en"],
    [133, "ru"], [74, "ru"], [154, "ru"]
  ];

  for (const [day, language] of examples) {
    const selection = core.getDailyVerseSelectionById(day);
    const verse = selection.verse;
    assert.ok(verse, `DV${day} should exist`);
    const response = await getImage(day, language);
    const png = Buffer.from(await response.arrayBuffer());
    const text = language === "ru" ? verse.text_ru : verse.text_en;
    const reference = language === "ru" ? verse.reference_ru : verse.reference_en;

    assert.equal(response.status, 200, `DV${day} (${language}) should render`);
    assert.match(response.headers.get("content-type"), /^image\/png/);
    assertPng(png);
    assert.ok(text.length > 0 && reference.length > 0);
    assert.ok(fitVerseText(text).lines.length > 0);
  }
});

test("image renderer preserves the complete verse in its wrapped SVG for English and Russian", () => {
  for (const [day, language] of [[50, "en"], [154, "ru"]]) {
    const verse = core.getDailyVerseSelectionById(day).verse;
    const text = language === "ru" ? verse.text_ru : verse.text_en;
    const reference = language === "ru" ? verse.reference_ru : verse.reference_en;
    const svg = makeVerseSvg({ text, reference, language });
    assert.ok(svg.includes(`<tspan x="540"`));
    assert.equal(fitVerseText(text).lines.join(" "), text);
    assert.ok(svg.includes(reference));
    assert.ok(svg.includes(language === "ru" ? "Пусть Писание объясняет Писание" : "Scripture explains Scripture"));
  }
});

test("JSON endpoint reuses the static Open Graph image and its post text matches the selected verse", async () => {
  const jsonResponse = await jsonHandler(new Request("https://uat.example/.netlify/functions/daily-verse-json?lang=ru"));
  const json = await jsonResponse.json();
  const selected = core.getDailyVerseSelectionById(json.day).verse;

  assert.equal(jsonResponse.status, 200);
  assert.equal(json.language, "ru");
  assert.equal(json.imageUrl, "https://uat.example/og-image.png");
  assert.equal(json.text, selected.text_ru);
  assert.equal(json.reference, selected.reference_ru);
  const reflection = typeof selected.interpretation_ru === "string" ? selected.interpretation_ru.trim() : "";
  const words = selected.text_ru.trim().replace(/\s+/g, " ").match(/\S+/gu) || [];
  const excerpt = words.length > 5
    ? `${words.slice(0, 5).join(" ").replace(/[\p{P}\p{S}]+$/u, "")}…`
    : selected.text_ru.trim().replace(/\s+/g, " ");
  assert.equal(json.facebookPostText, [
    `Стих дня — ${selected.reference_ru} — ${excerpt}\n${json.verseUrl}`,
    selected.text_ru,
    reflection.length <= 90 ? reflection : "",
  ].filter(Boolean).join("\n\n"));
  assert.ok(json.facebookPostText.startsWith(`Стих дня — ${selected.reference_ru} — ${excerpt}\n${json.verseUrl}\n\n${selected.text_ru}`));
  assert.equal(json.facebookPostText.split("\n")[1], json.verseUrl);
  assert.match(json.facebookPostText, new RegExp(`https://uat\\.example/ru/\\?day=${json.day}`));
});

test("short text remains large and long text is reduced to fit without omission", () => {
  const shortVerse = allVerses.find(verse => verse.text_en === "A time to heal.");
  const longVerse = allVerses.find(verse => verse.day === 50);
  assert.ok(shortVerse && longVerse);

  const shortFit = fitVerseText(shortVerse.text_en);
  const longFit = fitVerseText(longVerse.text_en);
  assert.ok(shortFit.fontSize > longFit.fontSize);
  assert.equal(longFit.lines.join(" "), longVerse.text_en);
  assertPng(renderDailyVersePng({ text: longVerse.text_en, reference: longVerse.reference_en }));
});

test("image endpoint validates method and day parameters", async () => {
  const badMethod = await imageHandler(new Request("https://uat.example/.netlify/functions/daily-verse-image?day=1", { method: "POST" }));
  const badDay = await imageHandler(new Request("https://uat.example/.netlify/functions/daily-verse-image?day=0"));
  assert.equal(badMethod.status, 405);
  assert.equal(badDay.status, 400);
});

test("Netlify image function packages Resvg, its Linux binary, and the bundled font", () => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  const config = readFileSync(new URL("../netlify.toml", import.meta.url), "utf8");
  const fontPath = fileURLToPath(new URL("../assets/fonts/NotoSerif-Variable.ttf", import.meta.url));

  assert.equal(manifest.dependencies["@resvg/resvg-js"], "2.6.2");
  assert.equal(lock.packages["node_modules/@resvg/resvg-js"].version, "2.6.2");
  assert.equal(lock.packages["node_modules/@resvg/resvg-js-linux-x64-gnu"].version, "2.6.2");
  assert.ok(config.includes('node_bundler = "esbuild"'));
  assert.ok(config.includes('"@resvg/resvg-js"'));
  assert.ok(config.includes('"@resvg/resvg-js-linux-x64-gnu"'));
  assert.ok(config.includes("assets/fonts/NotoSerif-Variable.ttf"));
  assert.equal(existsSync(fontPath), true);
});
