import test from "node:test";
import assert from "node:assert/strict";
import handler, { buildDailyVerseJson, normalizeLanguage } from "../netlify/functions/daily-verse-json.mjs";
import core from "../netlify/functions/_daily-verse-notification-core.js";

function expectedFacebookPostText({ heading, body, reference, reflection, verseUrl }) {
  const trimmedReflection = typeof reflection === "string" ? reflection.trim() : "";
  return [`${heading} — ${body}`, reference, trimmedReflection.length <= 90 ? trimmedReflection : "", verseUrl]
    .filter(Boolean)
    .join("\n\n");
}

test("JSON endpoint defaults to English and returns the current shared verse selection", async () => {
  const response = await handler(new Request("http://localhost:8888/.netlify/functions/daily-verse-json"));
  const body = await response.json();
  const selected = core.getCurrentDailyVerse();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(body.date, selected.expectedDateKey);
  assert.equal(body.day, selected.day);
  assert.equal(body.id, selected.verse.id);
  assert.equal(body.language, "en");
  assert.equal(body.text, selected.verse.text_en);
  assert.equal(body.reference, selected.verse.reference_en);
  assert.equal(body.verseUrl, `http://localhost:8888/?day=${selected.day}`);
  assert.equal(body.imageUrl, "http://localhost:8888/og-image.png");
  assert.equal(body.facebookPostText, expectedFacebookPostText({
    heading: "Verse of the Day", body: body.text, reference: body.reference,
    reflection: selected.verse.interpretation_en, verseUrl: body.verseUrl
  }));
  assert.ok(body.facebookPostText.startsWith(`Verse of the Day — ${body.text}\n\n${body.reference}`));
  assert.ok(body.facebookPostText.endsWith(body.verseUrl));
});

test("JSON endpoint returns Russian verse fields and a Russian direct URL", async () => {
  const response = await handler(new Request("https://deploy-preview-42--bibleforall.netlify.app/.netlify/functions/daily-verse-json?lang=ru"));
  const body = await response.json();
  const selected = core.getCurrentDailyVerse();

  assert.equal(response.status, 200);
  assert.equal(body.date, selected.expectedDateKey);
  assert.equal(body.day, selected.day);
  assert.equal(body.id, selected.verse.id);
  assert.equal(body.language, "ru");
  assert.equal(body.text, selected.verse.text_ru);
  assert.equal(body.reference, selected.verse.reference_ru);
  assert.equal(body.verseUrl, `https://deploy-preview-42--bibleforall.netlify.app/ru/?day=${selected.day}`);
  assert.equal(body.imageUrl, "https://deploy-preview-42--bibleforall.netlify.app/og-image.png");
  assert.equal(body.facebookPostText, expectedFacebookPostText({
    heading: "Стих дня", body: body.text, reference: body.reference,
    reflection: selected.verse.interpretation_ru, verseUrl: body.verseUrl
  }));
  assert.ok(body.facebookPostText.endsWith(body.verseUrl));
});

test("JSON URL uses the incoming Production origin and invalid language defaults to English", async () => {
  const response = await handler(new Request("https://bibleforall.ca/.netlify/functions/daily-verse-json?lang=fr"));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.language, "en");
  assert.match(body.verseUrl, /^https:\/\/bibleforall\.ca\/\?day=\d+$/);
  assert.equal(body.imageUrl, "https://bibleforall.ca/og-image.png");
  assert.ok(body.facebookPostText.includes(body.verseUrl));
  assert.ok(body.facebookPostText.includes(body.text));
  assert.ok(body.facebookPostText.includes(body.reference));
});

test("language normalization accepts Russian and otherwise defaults to English", () => {
  assert.equal(normalizeLanguage("ru"), "ru");
  assert.equal(normalizeLanguage("RU"), "ru");
  assert.equal(normalizeLanguage("en"), "en");
  assert.equal(normalizeLanguage("fr"), "en");
  assert.equal(normalizeLanguage(""), "en");
});

test("payload builder requires selected verse content and preserves selected record fields", () => {
  const verse = {
    id: "daily-2026-09-06",
    text_en: "A verse.",
    text_ru: "Стих.",
    reference_en: "Psalm 1:1",
    reference_ru: "Псалом 1:1"
  };
  const selection = { expectedDateKey: "2026-09-06", day: 5, verse };

  assert.deepEqual(buildDailyVerseJson(selection, "en", "https://uat.example"), {
    date: "2026-09-06",
    day: 5,
    id: "daily-2026-09-06",
    language: "en",
    text: "A verse.",
    reference: "Psalm 1:1",
    verseUrl: "https://uat.example/?day=5",
    imageUrl: "https://uat.example/og-image.png",
    facebookPostText: "Verse of the Day — A verse.\n\nPsalm 1:1\n\nhttps://uat.example/?day=5"
  });
  assert.equal(buildDailyVerseJson({ ...selection, verse: null }, "en", "https://uat.example"), null);
});

test("Facebook post text includes only an existing short reflection and places the verse URL last", () => {
  const selection = {
    expectedDateKey: "2026-09-06",
    day: 5,
    verse: {
      id: "short-reflection",
      text_en: "A verse from the source data.",
      reference_en: "Psalm 1:1",
      interpretation_en: "An existing short reflection."
    }
  };
  const withReflection = buildDailyVerseJson(selection, "en", "https://uat.example");
  assert.equal(withReflection.facebookPostText,
    "Verse of the Day — A verse from the source data.\n\nPsalm 1:1\n\nAn existing short reflection.\n\nhttps://uat.example/?day=5");

  const tooLong = buildDailyVerseJson({
    ...selection,
    verse: { ...selection.verse, interpretation_en: "A".repeat(91) }
  }, "en", "https://uat.example");
  assert.equal(tooLong.facebookPostText,
    "Verse of the Day — A verse from the source data.\n\nPsalm 1:1\n\nhttps://uat.example/?day=5");

  const noReflection = buildDailyVerseJson({
    ...selection,
    verse: { id: "no-reflection", text_en: "A verse.", reference_en: "Psalm 1:1" }
  }, "en", "https://uat.example");
  assert.equal(noReflection.facebookPostText,
    "Verse of the Day — A verse.\n\nPsalm 1:1\n\nhttps://uat.example/?day=5");
});

test("JSON endpoint rejects methods other than GET", async () => {
  const response = await handler(new Request("http://localhost/.netlify/functions/daily-verse-json", { method: "POST" }));
  assert.equal(response.status, 405);
});
