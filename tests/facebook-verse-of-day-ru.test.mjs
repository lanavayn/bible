import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import notificationCore from "../netlify/functions/_daily-verse-notification-core.js";
import { buildDailyVerseJson } from "../netlify/functions/daily-verse-json.mjs";
import { runFacebookVerseOfDay } from "../netlify/functions/facebook-verse-of-day.mjs";
import handler, {
  FACEBOOK_IMAGE_PATH,
  EXPECTED_RUSSIAN_PAGE_ID,
  buildRussianFacebookPostText,
  config,
  getTorontoDateTime,
  getProductionSiteUrl,
  runRussianFacebookVerseOfDay
} from "../netlify/functions/facebook-verse-of-day-ru.mjs";

const PAGE_ID = "1562435473613399";
const PAGE_NAME = "Библия для всех - Bible for All.ca";
const PAGE_TOKEN = "russian-test-token-that-must-not-be-logged";
const SITE_URL = "https://bibleforall.ca";
const PUBLISH_TIME_DST = new Date("2026-09-06T14:00:00.000Z");
const PUBLISH_TIME_STANDARD = new Date("2026-12-18T15:00:00.000Z");

function makeEnv(overrides = {}) {
  return {
    SITE_NAME: "lana-bible-2025",
    URL: SITE_URL,
    FACEBOOK_RU_AUTOPUBLISH_ENABLED: "true",
    FACEBOOK_RU_PAGE_ID: PAGE_ID,
    FACEBOOK_RU_PAGE_ACCESS_TOKEN: PAGE_TOKEN,
    ...overrides
  };
}

function mockResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function getExpectedVerse(now = PUBLISH_TIME_DST) {
  return buildDailyVerseJson(notificationCore.getCurrentDailyVerse(now), "ru", SITE_URL);
}

function getExpectedCaption(now = PUBLISH_TIME_DST) {
  const selection = notificationCore.getCurrentDailyVerse(now);
  return buildRussianFacebookPostText(
    buildDailyVerseJson(selection, "ru", SITE_URL),
    selection.verse?.interpretation_ru
  );
}

function runWithClaim(options = {}) {
  return runRussianFacebookVerseOfDay({ claimPublicationDate: async () => true, ...options });
}

function readJpegDimensions(buffer) {
  const startMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) { offset += 1; continue; }
    while (buffer[offset] === 0xff) offset += 1;
    const marker = buffer[offset++];
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const segmentLength = buffer.readUInt16BE(offset);
    if (startMarkers.has(marker)) {
      return { height: buffer.readUInt16BE(offset + 3), width: buffer.readUInt16BE(offset + 5) };
    }
    offset += segmentLength;
  }
  return null;
}

test("Russian schedule maps UTC triggers to 10:00 Toronto in both seasons", () => {
  assert.equal(config.schedule, "0 14,15 * * *");
  assert.deepEqual(getTorontoDateTime(PUBLISH_TIME_DST), { date: "2026-09-06", hour: 10, minute: 0 });
  assert.deepEqual(getTorontoDateTime(PUBLISH_TIME_STANDARD), { date: "2026-12-18", hour: 10, minute: 0 });
  assert.deepEqual(getTorontoDateTime(new Date("2026-09-06T15:00:00.000Z")), { date: "2026-09-06", hour: 11, minute: 0 });
  assert.deepEqual(getTorontoDateTime(new Date("2026-12-18T14:00:00.000Z")), { date: "2026-12-18", hour: 9, minute: 0 });
});

test("Russian banner is a 1200x240 JPEG with the requested Russian labels", async () => {
  const image = await readFile(new URL("../images/facebook/daily-verse-banner-ru-1200x240.jpg", import.meta.url));
  assert.equal(FACEBOOK_IMAGE_PATH, "/images/facebook/daily-verse-banner-ru-1200x240.jpg");
  assert.deepEqual([...image.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.deepEqual(readJpegDimensions(image), { width: 1200, height: 240 });
  assert.ok(image.length > 0 && image.length < 1024 * 1024);
});

test("Russian caption matches the English reference-intro-link-verse-reflection order using Russian data", () => {
  const selection = notificationCore.getCurrentDailyVerse(PUBLISH_TIME_DST);
  const verse = getExpectedVerse();
  const caption = getExpectedCaption();
  const expectedUrl = `${SITE_URL}/ru/?day=${selection.day}`;
  const parts = caption.split("\n\n");
  const introAndLink = parts[0].split("\n");
  assert.equal(verse.language, "ru");
  assert.equal(verse.text, selection.verse.text_ru);
  assert.equal(verse.reference, selection.verse.reference_ru);
  assert.equal(verse.verseUrl, expectedUrl);
  assert.match(introAndLink[0], new RegExp(`^${selection.verse.reference_ru} — `));
  assert.match(introAndLink[0], /…$/);
  assert.equal(introAndLink[1], expectedUrl);
  assert.equal(parts[1], selection.verse.text_ru);
  assert.equal(parts.at(-1), selection.verse.interpretation_ru);
  assert.equal(caption, verse.facebookPostText);
  if (selection.verse.interpretation_ru?.length <= 140) {
    assert.equal(parts[2], selection.verse.interpretation_ru);
  }
  assert.equal(caption.includes("📖 Стих дня"), false);
  assert.equal(caption.includes(selection.verse.text_en), false);
  assert.equal(caption.includes(selection.verse.reference_en), false);
  assert.equal(caption.includes(selection.verse.interpretation_en), false);
  assert.match(verse.verseUrl, /^https:\/\/bibleforall\.ca\/ru\/\?day=\d+$/);
});

test("Russian caption omits an overlong reflection and refuses links outside Production Russian page", () => {
  const verse = { text: "Русский стих", reference: "Псалом 1:1", verseUrl: `${SITE_URL}/ru/?day=1` };
  assert.equal(buildRussianFacebookPostText(verse, "x".repeat(141)), "Псалом 1:1 — Русский стих\nhttps://bibleforall.ca/ru/?day=1\n\nРусский стих");
  assert.equal(buildRussianFacebookPostText({ ...verse, verseUrl: "https://bibleforall.ca/?day=1" }), "");
  assert.equal(buildRussianFacebookPostText({ ...verse, verseUrl: "https://bible-uat.netlify.app/ru/?day=1" }), "");
});

test("Russian publisher is restricted to the bibleforall.ca Production site", () => {
  assert.equal(EXPECTED_RUSSIAN_PAGE_ID, PAGE_ID);
  assert.equal(getProductionSiteUrl("lana-bible-2025", SITE_URL), SITE_URL);
  assert.equal(getProductionSiteUrl("bible-uat", "https://bible-uat.netlify.app"), null);
  assert.equal(getProductionSiteUrl("lana-bible-2025", "http://bibleforall.ca"), null);
  assert.equal(getProductionSiteUrl("lana-bible-2025", "https://other.netlify.app"), null);
});

test("missing or disabled Russian settings and the English Page ID cause no API calls", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; throw new Error("unexpected API request"); };
  assert.equal((await runRussianFacebookVerseOfDay({ now: PUBLISH_TIME_DST, env: makeEnv({ FACEBOOK_RU_AUTOPUBLISH_ENABLED: undefined }), fetchImpl })).reason, "disabled");
  assert.equal((await runRussianFacebookVerseOfDay({ now: PUBLISH_TIME_DST, env: makeEnv({ FACEBOOK_RU_AUTOPUBLISH_ENABLED: "false" }), fetchImpl })).reason, "disabled");
  assert.equal((await runRussianFacebookVerseOfDay({ now: PUBLISH_TIME_DST, env: makeEnv({ FACEBOOK_RU_PAGE_ID: "1444739262063340" }), fetchImpl })).reason, "invalid-russian-page-configuration");
  assert.equal((await runRussianFacebookVerseOfDay({ now: PUBLISH_TIME_DST, env: makeEnv({ FACEBOOK_RU_PAGE_ID: "61597619856565" }), fetchImpl })).reason, "invalid-russian-page-configuration");
  assert.equal((await runRussianFacebookVerseOfDay({ now: PUBLISH_TIME_DST, env: makeEnv({ FACEBOOK_RU_PAGE_ACCESS_TOKEN: "" }), fetchImpl })).reason, "invalid-russian-page-configuration");
  assert.equal(calls, 0);
});

test("publisher checks Page posts then publishes Russian banner through Photos API", async () => {
  const requests = [];
  const expectedCaption = getExpectedCaption();
  const response = await runWithClaim({
    now: PUBLISH_TIME_DST,
    env: makeEnv(),
    fetchImpl: async (input, options) => {
      requests.push({ url: String(input), options });
      if (requests.length === 1) return mockResponse(200, { id: PAGE_ID, name: PAGE_NAME });
      if (requests.length === 2) return mockResponse(200, { id: PAGE_ID, name: PAGE_NAME });
      if (requests.length === 3) return mockResponse(200, { data: [] });
      return mockResponse(200, { post_id: "ru-post-1" });
    }
  });
  assert.equal(response.status, "published");
  assert.equal(response.postId, "ru-post-1");
  assert.equal(requests.length, 4);
  assert.equal(new URL(requests[0].url).pathname.endsWith("/me"), true);
  assert.equal(new URL(requests[1].url).pathname.endsWith(`/${PAGE_ID}`), true);
  assert.match(requests[2].url, /\/1562435473613399\/posts\?/);
  assert.equal(requests[2].options.method, "GET");
  assert.match(requests[3].url, /\/1562435473613399\/photos$/);
  assert.equal(requests[3].options.method, "POST");
  const body = requests[3].options.body;
  assert.equal(body.get("url"), `${SITE_URL}${FACEBOOK_IMAGE_PATH}`);
  assert.equal(body.get("caption"), expectedCaption);
  assert.equal(body.get("published"), "true");
});

test("same-day Russian duplicate skips Photos API", async () => {
  let posts = 0;
  let claims = 0;
  const message = getExpectedCaption();
  const response = await runRussianFacebookVerseOfDay({
    now: PUBLISH_TIME_DST,
    env: makeEnv(),
    claimPublicationDate: async claim => { claims += 1; assert.deepEqual(claim, { language: "ru", pageId: PAGE_ID, torontoDate: "2026-09-06" }); return true; },
    fetchImpl: async (input, options) => {
      const url = new URL(input);
      assert.equal(options.method, "GET");
      if (url.pathname.endsWith("/me")) return mockResponse(200, { id: PAGE_ID, name: PAGE_NAME });
      if (url.pathname.endsWith(`/${PAGE_ID}`)) return mockResponse(200, { id: PAGE_ID, name: PAGE_NAME });
      posts += 1;
      return mockResponse(200, { data: [{ id: "already-posted", message, created_time: "2026-09-06T10:00:00-04:00" }] });
    }
  });
  assert.equal(response.reason, "duplicate");
  assert.equal(response.postId, "already-posted");
  assert.equal(claims, 1);
  assert.equal(posts, 1);
});

test("a shared atomic Blobs claim for the RU page and Toronto date blocks a second instance", async () => {
  const claimed = new Set();
  const claim = async ({ language, pageId, torontoDate }) => {
    const key = `${language}:${pageId}:${torontoDate}`;
    if (claimed.has(key)) return false;
    claimed.add(key);
    return true;
  };
  let fetchCalls = 0;
  const fetchImpl = async (_input, options) => {
    fetchCalls += 1;
    if (fetchCalls === 1 || fetchCalls === 2 || fetchCalls === 5 || fetchCalls === 6) return mockResponse(200, { id: PAGE_ID, name: PAGE_NAME });
    return options.method === "GET" ? mockResponse(200, { data: [] }) : mockResponse(200, { id: "ru-created" });
  };
  const first = await runRussianFacebookVerseOfDay({ now: PUBLISH_TIME_DST, env: makeEnv(), claimPublicationDate: claim, fetchImpl, inFlightDates: new Set() });
  const second = await runRussianFacebookVerseOfDay({ now: PUBLISH_TIME_DST, env: makeEnv(), claimPublicationDate: claim, fetchImpl, inFlightDates: new Set() });
  assert.equal(first.status, "published");
  assert.equal(second.reason, "publication-already-claimed");
  assert.equal(fetchCalls, 6);
});

test("a duplicate-read error stops publication", async () => {
  let calls = 0;
  const response = await runWithClaim({
    now: PUBLISH_TIME_DST,
    env: makeEnv(),
    fetchImpl: async input => {
      calls += 1;
      const url = new URL(input);
      if (url.pathname.endsWith("/me")) return mockResponse(200, { id: PAGE_ID, name: PAGE_NAME });
      if (url.pathname.endsWith(`/${PAGE_ID}`)) return mockResponse(200, { id: PAGE_ID, name: PAGE_NAME });
      return mockResponse(400, { error: { code: 200 } });
    }
  });
  assert.equal(response.status, "failed");
  assert.equal(response.reason, "duplicate-check-failed");
  assert.equal(calls, 3);
});

test("a mismatched Russian Page Token identity cannot claim or publish", async () => {
  let claims = 0;
  let postRequests = 0;
  const response = await runRussianFacebookVerseOfDay({
    now: PUBLISH_TIME_DST,
    env: makeEnv(),
    claimPublicationDate: async () => { claims += 1; return true; },
    fetchImpl: async input => {
      postRequests += 1;
      const url = new URL(input);
      if (url.pathname.endsWith("/me")) return mockResponse(200, { id: PAGE_ID, name: "Bible for All.ca" });
      return mockResponse(200, { id: PAGE_ID, name: "Bible for All.ca" });
    }
  });
  assert.equal(response.reason, "russian-page-identity-unverified");
  assert.equal(claims, 0);
  assert.equal(postRequests, 2);
});

test("a Russian Page failure does not block the independent English publisher", async () => {
  const ruFailure = await runRussianFacebookVerseOfDay({
    now: PUBLISH_TIME_DST,
    env: makeEnv(),
    claimPublicationDate: async () => { throw new Error("Russian identity should fail before claiming"); },
    fetchImpl: async input => {
      const url = new URL(input);
      if (url.pathname.endsWith("/me")) return mockResponse(200, { id: PAGE_ID, name: "Wrong Page" });
      return mockResponse(200, { id: PAGE_ID, name: "Wrong Page" });
    }
  });
  assert.equal(ruFailure.reason, "russian-page-identity-unverified");

  const en = await runFacebookVerseOfDay({
    now: PUBLISH_TIME_DST,
    env: {
      SITE_NAME: "bible-uat",
      URL: "https://bible-uat.netlify.app",
      FACEBOOK_AUTOPUBLISH_ENABLED: "true",
      FACEBOOK_PAGE_ID: "1444739262063340",
      FACEBOOK_PAGE_ACCESS_TOKEN: "separate-english-test-token"
    },
    claimPublicationDate: async () => true,
    inFlightDates: new Set(),
    fetchImpl: async (_input, options) => options.method === "GET"
      ? mockResponse(200, { data: [] })
      : mockResponse(200, { id: "english-post" })
  });
  assert.equal(en.status, "published");
});

test("publisher ignores out-of-window and UAT invocations without API requests", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; throw new Error("unexpected API request"); };
  const wrongSite = await runRussianFacebookVerseOfDay({ now: PUBLISH_TIME_DST, env: makeEnv({ SITE_NAME: "bible-uat", URL: "https://bible-uat.netlify.app" }), fetchImpl });
  const wrongTime = await runRussianFacebookVerseOfDay({ now: new Date("2026-09-06T15:00:00.000Z"), env: makeEnv(), fetchImpl });
  assert.equal(wrongSite.reason, "wrong-site");
  assert.equal(wrongTime.reason, "outside-toronto-10am-window");
  assert.equal(calls, 0);
});
