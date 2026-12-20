import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler, { buildDailyVerseJson, normalizeLanguage } from "../netlify/functions/daily-verse-json.mjs";
import core from "../netlify/functions/_daily-verse-notification-core.js";

const dailyData = JSON.parse(readFileSync(new URL("../data/daily/daily-151-180.json", import.meta.url), "utf8"));

function expectedFacebookPostText({ body, reference, reflection, verseUrl, reflectionLimit = 90 }) {
  const trimmedReflection = typeof reflection === "string" ? reflection.trim() : "";
  const words = body.trim().replace(/\s+/g, " ").match(/\S+/gu) || [];
  const excerpt = words.length > 5
    ? `${words.slice(0, 5).join(" ").replace(/[\p{P}\p{S}]+$/u, "")}…`
    : body.trim().replace(/\s+/g, " ");
  return [
    `${reference} — ${excerpt}\n${verseUrl}`,
    body,
    trimmedReflection.length <= reflectionLimit ? trimmedReflection : ""
  ].filter(Boolean).join("\n\n");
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
    body: body.text, reference: body.reference,
    reflection: selected.verse.interpretation_en, verseUrl: body.verseUrl
  }));
  assert.ok(body.facebookPostText.startsWith(`${body.reference} — ${body.text.trim().split(/\s+/).slice(0, 5).join(" ").replace(/[\p{P}\p{S}]+$/u, "")}…\n${body.verseUrl}\n\n${body.text}`));
  assert.equal(body.facebookPostText.split("\n")[1], body.verseUrl);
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
    body: body.text, reference: body.reference,
    reflection: selected.verse.interpretation_ru, verseUrl: body.verseUrl, reflectionLimit: 140
  }));
  assert.equal(body.facebookPostText.split("\n")[1], body.verseUrl);
});

test("daily endpoint selects DV174, DV173, DV175, and the resumed queue on Dec 20-23 in both languages", async () => {
  const scenarios = [
    { date: "2026-12-20T17:00:00.000Z", expectedDay: 174 },
    { date: "2026-12-21T17:00:00.000Z", expectedDay: 173 },
    { date: "2026-12-22T17:00:00.000Z", expectedDay: 175 },
    { date: "2026-12-23T17:00:00.000Z", expectedDay: 162 }
  ];

  for (const { date, expectedDay } of scenarios) {
    const instant = new Date(date);
    const selected = core.getCurrentDailyVerse(instant);
    assert.equal(selected.expectedDateKey, date.slice(0, 10));
    assert.equal(selected.day, expectedDay);
    assert.equal(selected.verse.day, expectedDay);

    for (const language of ["en", "ru"]) {
      const RealDate = globalThis.Date;
      const fixedTimestamp = instant.valueOf();
      globalThis.Date = class FixedDate extends RealDate {
        constructor(...args) {
          super(...(args.length ? args : [fixedTimestamp]));
        }

        static now() {
          return fixedTimestamp;
        }
      };

      try {
        const response = await handler(new Request(`https://bible-uat.netlify.app/.netlify/functions/daily-verse-json?lang=${language}`));
        const payload = await response.json();
        const expectedText = language === "ru" ? selected.verse.text_ru : selected.verse.text_en;
        const expectedReference = language === "ru" ? selected.verse.reference_ru : selected.verse.reference_en;
        const languagePath = language === "ru" ? "/ru/" : "/";

        assert.equal(response.status, 200);
        assert.equal(payload.date, date.slice(0, 10));
        assert.equal(payload.day, expectedDay);
        assert.equal(payload.language, language);
        assert.equal(payload.text, expectedText);
        assert.equal(payload.reference, expectedReference);
        assert.equal(payload.verseUrl, `https://bible-uat.netlify.app${languagePath}?day=${expectedDay}`);
      } finally {
        globalThis.Date = RealDate;
      }
    }
  }
});

test("DV175 keeps the agreed Russian and English fields and exactly three related passages", () => {
  const matches = dailyData.verses.filter(verse => verse.day === 175);
  assert.equal(matches.length, 1);
  const verse = matches[0];
  assert.equal(verse.topic.ru, "Не осуждай других");
  assert.equal(verse.topic.en, "Do Not Judge Others");
  assert.equal(verse.reference_ru, "Матфея 7:1-2");
  assert.equal(verse.reference_en, "Matthew 7:1-2");
  assert.equal(verse.text_ru, "Не судите, да не судимы будете, ибо каким судом судите, таким будете судимы; и какою мерою мерите, такою и вам будут мерить.");
  assert.equal(verse.text_en, "Don’t judge, so that you won’t be judged. For with whatever judgment you judge, you will be judged; and with whatever measure you measure, it will be measured to you.");
  assert.equal(verse.interpretation_ru, "Мы не вправе осуждать других, ведь единственный Судья — Господь Бог.");
  assert.equal(verse.interpretation_en, "We have no right to judge others, for the Lord God is the only Judge.");
  assert.equal(verse.related.length, 3);
  assert.equal(new Set(dailyData.verses.map(item => item.day)).size, dailyData.verses.length);
});

test("Russian post text preserves the existing reflection up to 140 characters without changing English limit", () => {
  const selection = {
    expectedDateKey: "2026-12-20",
    day: 174,
    verse: {
      id: "reflection-limit",
      text_ru: "Русский стих из проекта.",
      reference_ru: "1 Петра 5:6",
      interpretation_ru: "Смиряйтесь пред Господом и доверяйте Ему, даже когда обстоятельства складываются не так, как мы хотим. Господь заботится о нас."
    }
  };
  const russian = buildDailyVerseJson(selection, "ru", "https://bible-uat.netlify.app");
  assert.match(russian.facebookPostText, /1 Петра 5:6 — Русский стих из проекта\./);
  assert.ok(russian.facebookPostText.endsWith(selection.verse.interpretation_ru));

  const tooLongRussian = buildDailyVerseJson({
    ...selection,
    verse: { ...selection.verse, interpretation_ru: "А".repeat(141) }
  }, "ru", "https://bible-uat.netlify.app");
  assert.equal(tooLongRussian.facebookPostText.endsWith("А".repeat(141)), false);

  const english = buildDailyVerseJson({
    ...selection,
    verse: { id: "english-limit", text_en: "English verse.", reference_en: "1 Peter 5:6", interpretation_en: "A".repeat(91) }
  }, "en", "https://bible-uat.netlify.app");
  assert.equal(english.facebookPostText.includes("A".repeat(91)), false);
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
    facebookPostText: "Psalm 1:1 — A verse.\nhttps://uat.example/?day=5\n\nA verse."
  });
  assert.equal(buildDailyVerseJson({ ...selection, verse: null }, "en", "https://uat.example"), null);
});

test("Facebook post text puts a short verse intro and URL first, then full text and any existing short reflection", () => {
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
    "Psalm 1:1 — A verse from the source…\nhttps://uat.example/?day=5\n\nA verse from the source data.\n\nAn existing short reflection.");

  const tooLong = buildDailyVerseJson({
    ...selection,
    verse: { ...selection.verse, interpretation_en: "A".repeat(91) }
  }, "en", "https://uat.example");
  assert.equal(tooLong.facebookPostText,
    "Psalm 1:1 — A verse from the source…\nhttps://uat.example/?day=5\n\nA verse from the source data.");

  const noReflection = buildDailyVerseJson({
    ...selection,
    verse: { id: "no-reflection", text_en: "A verse.", reference_en: "Psalm 1:1" }
  }, "en", "https://uat.example");
  assert.equal(noReflection.facebookPostText,
    "Psalm 1:1 — A verse.\nhttps://uat.example/?day=5\n\nA verse.");
});

test("Facebook intro truncates only at a word boundary and omits ellipsis for a short verse", () => {
  const selection = {
    expectedDateKey: "2026-09-06",
    day: 86,
    verse: {
      id: "boundary-preview",
      text_en: "Most certainly I tell you, he who hears my word.",
      reference_en: "John 5:24"
    }
  };
  const longVerse = buildDailyVerseJson(selection, "en", "https://uat.example");
  assert.equal(longVerse.facebookPostText.split("\n")[0],
    "John 5:24 — Most certainly I tell you…");
  assert.equal(longVerse.facebookPostText.split("\n")[1], "https://uat.example/?day=86");
  assert.ok(longVerse.facebookPostText.includes(`\n\n${selection.verse.text_en}`));

  const shortVerse = buildDailyVerseJson({
    ...selection,
    verse: { id: "short", text_en: "Be still.", reference_en: "Psalm 46:10" }
  }, "en", "https://uat.example");
  assert.equal(shortVerse.facebookPostText.split("\n")[0], "Psalm 46:10 — Be still.");
  assert.equal(shortVerse.facebookPostText.includes("…"), false);
});

test("JSON endpoint rejects methods other than GET", async () => {
  const response = await handler(new Request("http://localhost/.netlify/functions/daily-verse-json", { method: "POST" }));
  assert.equal(response.status, 405);
});
