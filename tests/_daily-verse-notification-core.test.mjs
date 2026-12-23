import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const selector = require("../js/daily-verse-selector.js");
const core = require("../netlify/functions/_daily-verse-notification-core.js");
const rotationConfig = JSON.parse(
  readFileSync(new URL("../data/daily/verse-rotation.json", import.meta.url), "utf8")
);

const ENV_KEYS = [
  "NODE_ENV",
  "DAILY_VERSE_LOCAL_TEST",
  "DAILY_VERSE_SCHEDULE_ENABLED",
  "ONESIGNAL_APP_ID",
  "ONESIGNAL_REST_API_KEY",
  "SITE_URL",
  "NETLIFY",
  "CONTEXT"
];
const ORIGINAL_ENV = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));

function resetEnv() {
  for (const key of ENV_KEYS) {
    if (ORIGINAL_ENV[key] === undefined) delete process.env[key];
    else process.env[key] = ORIGINAL_ENV[key];
  }
}

function makeTorontoNoonUtc(dateKey) {
  return new Date(`${dateKey}T16:00:00.000Z`);
}

test.afterEach(resetEnv);

test("OneSignal notification diagnostics retain status and counts without logging identifiers or response bodies", async () => {
  const env = {
    ONESIGNAL_APP_ID: "onesignal-app-id-test-only",
    ONESIGNAL_REST_API_KEY: "onesignal-rest-key-test-only",
    DAILY_VERSE_SCHEDULE_ENABLED: "true",
    SITE_URL: "https://example.test"
  };
  const oldFetch = globalThis.fetch;
  const oldConsole = { info: console.info, warn: console.warn, error: console.error };
  const logs = [];
  const oldEnv = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  let fetchCount = 0;

  Object.assign(process.env, env);
  globalThis.fetch = async () => {
    fetchCount += 1;
    return fetchCount === 1
      ? new Response(JSON.stringify({ id: "notification-id-private", recipients: 9, providerMarker: "full-post-response-private" }), { status: 200 })
      : new Response(JSON.stringify({ successful: 8, failed: 1, deliveryMarker: "full-delivery-response-private" }), { status: 200 });
  };
  for (const level of Object.keys(oldConsole)) console[level] = (...args) => logs.push([level, ...args]);

  try {
    const result = await core.sendDailyVerseNotification({
      source: "scheduled",
      language: "en",
      now: "2026-09-06T14:00:00.000Z"
    });
    const output = JSON.stringify({ result, logs });

    assert.equal(result.oneSignalHttpStatus, 200);
    assert.equal(result.recipientCount, 9);
    assert.equal(result.oneSignalDelivery.successful, 8);
    assert.equal(result.oneSignalDelivery.failed, 1);
    assert.equal(fetchCount, 2);
    assert.doesNotMatch(output, /onesignal-app-id-test-only|onesignal-rest-key-test-only|notification-id-private|full-post-response-private|full-delivery-response-private|rawResponseText|oneSignalRawResponseText/);
    assert.match(output, /onesignal_publish/);
    assert.match(output, /delivery_lookup/);
    assert.match(output, /"recipientCount":9/);
  } finally {
    globalThis.fetch = oldFetch;
    Object.assign(console, oldConsole);
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("OneSignal rejection logs safe provider status and code without the response body", async () => {
  const env = {
    ONESIGNAL_APP_ID: "onesignal-app-id-test-only",
    ONESIGNAL_REST_API_KEY: "onesignal-rest-key-test-only",
    DAILY_VERSE_SCHEDULE_ENABLED: "true",
    SITE_URL: "https://example.test"
  };
  const oldFetch = globalThis.fetch;
  const oldConsole = { info: console.info, warn: console.warn, error: console.error };
  const logs = [];
  const oldEnv = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  globalThis.fetch = async () => new Response(JSON.stringify({ errors: [{ code: "quota-9", title: "private-provider-response" }] }), { status: 400 });
  for (const level of Object.keys(oldConsole)) console[level] = (...args) => logs.push([level, ...args]);
  Object.assign(process.env, env);

  try {
    await assert.rejects(
      core.sendDailyVerseNotification({
        source: "scheduled",
        language: "en",
        now: "2026-09-06T14:00:00.000Z"
      }),
      error => error.statusCode === 502
        && error.phase === "onesignal_publish"
        && error.providerStatus === 400
        && error.providerErrorCode === "quota-9"
        && !("body" in error)
    );
    const output = JSON.stringify(logs);
    assert.match(output, /onesignal_publish/);
    assert.match(output, /"status":400/);
    assert.match(output, /quota-9/);
    assert.doesNotMatch(output, /onesignal-app-id-test-only|onesignal-rest-key-test-only|private-provider-response|rawOneSignalResponseText|oneSignalResponse/);
  } finally {
    globalThis.fetch = oldFetch;
    Object.assign(console, oldConsole);
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("daily rotation uses ordinary verse IDs and has no reserved slots", () => {
  const validation = selector.validateDailyRotationConfig(rotationConfig);
  const verseIds = rotationConfig.slots;
  const duplicateIds = [...new Set(verseIds.filter((id, index) => verseIds.indexOf(id) !== index))];

  assert.equal(validation.valid, true);
  assert.equal(validation.positionCount, rotationConfig.slots.length);
  assert.equal(verseIds.every(Number.isInteger), true);
  assert.equal(Object.hasOwn(rotationConfig, "reserved"), false);
  assert.equal(Object.hasOwn(rotationConfig, "dateOverrides"), false);
  assert.equal(rotationConfig.insertions["2026-12-20"], 174);
  assert.equal(rotationConfig.insertions["2026-12-21"], 173);
  assert.equal(rotationConfig.insertions["2026-12-22"], 175);
  assert.equal(duplicateIds.length > 0, true);
  assert.equal(verseIds.includes(55), true);
  assert.equal(verseIds.includes(88), true);

  for (const verseId of [150, 151, 152, 153, 154]) {
    assert.equal(verseIds.includes(verseId), true);
  }

  const scheduledIds = new Set([
    ...verseIds,
    ...Object.values(rotationConfig.insertions),
    ...Array.from({ length: 50 }, (_, index) => rotationConfig.easterVerseId + index)
  ]);
  for (let verseId = 1; verseId <= 175; verseId += 1) {
    assert.equal(scheduledIds.has(verseId), true, `DV${verseId} should remain scheduled`);
  }
});

test("December insertions keep their dates and shift ordinary verses without losing them", () => {
  const dec20 = selector.selectDailyVerse({ date: "2026-12-20", rotationConfig });
  const dec21 = selector.selectDailyVerse({ date: "2026-12-21", rotationConfig });
  const dec22 = selector.selectDailyVerse({ date: "2026-12-22", rotationConfig });
  const dec23 = selector.selectDailyVerse({ date: "2026-12-23", rotationConfig });
  const dec24 = selector.selectDailyVerse({ date: "2026-12-24", rotationConfig });
  const dec25 = selector.selectDailyVerse({ date: "2026-12-25", rotationConfig });
  const dec26 = selector.selectDailyVerse({ date: "2026-12-26", rotationConfig });
  const future174 = selector.selectDailyVerse({ date: "2027-05-30", rotationConfig });
  const future173 = selector.selectDailyVerse({ date: "2027-05-31", rotationConfig });

  assert.equal(dec20.verseId, 174);
  assert.equal(dec21.verseId, 173);
  assert.equal(selector.selectDailyVerse({ date: "2026-12-22", rotationConfig }).verseId, 175);
  assert.equal(selector.selectDailyVerse({ date: "2026-12-23", rotationConfig }).verseId, 162);
  assert.equal(dec20.source, "insertion");
  assert.equal(dec21.source, "insertion");
  assert.equal(dec20.rotationSlotIndex, 105);
  assert.equal(dec21.rotationSlotIndex, 105);
  assert.equal(dec22.verseId, 175);
  assert.equal(dec22.source, "insertion");
  assert.equal(dec23.verseId, 162);
  assert.equal(dec24.verseId, 176);
  assert.equal(dec24.source, "annual-insertion");
  assert.equal(dec25.verseId, 177);
  assert.equal(dec25.source, "annual-insertion");
  assert.equal(dec26.verseId, 112);
  assert.equal(new Set([25, dec20.verseId, dec21.verseId, dec22.verseId, dec23.verseId, dec24.verseId, dec25.verseId, dec26.verseId]).size, 8);

  for (const [date, verseId] of [
    ["2027-01-02", 163],
    ["2027-01-13", 164],
    ["2027-01-24", 165],
    ["2027-02-04", 166],
    ["2027-02-15", 167],
    ["2027-07-16", 168],
    ["2027-07-27", 169]
  ]) {
    const inserted = selector.selectDailyVerse({ date, rotationConfig });
    assert.equal(inserted.verseId, verseId, `${date} should retain inserted DV${verseId}`);
    assert.equal(inserted.source, "insertion");
  }

  assert.equal(future174.verseId, 89);
  assert.equal(future174.dateKey, "2027-05-30");
  assert.equal(future173.verseId, 31);
  assert.equal(future173.dateKey, "2027-05-31");
});

test("all selections before Dec 20 retain their previous date and verse", () => {
  const selections = [];
  for (let date = rotationConfig.rotationStartDate; date <= "2026-12-19"; date = selector.addDaysToDateKey(date, 1)) {
    const selection = selector.selectDailyVerse({ date, rotationConfig });
    selections.push([date, selection.verseId, selection.source]);
  }

  const fingerprint = crypto.createHash("sha256").update(JSON.stringify(selections)).digest("hex");
  assert.equal(selections.length, 105);
  assert.equal(fingerprint, "ba687df3c34648f3a140c219d95b98cf4cd94ff0b973246691bd4800b23889b2");
});

test("legacy Verse 154 is followed by the approved first rotation verse", () => {
  const legacy = selector.selectDailyVerse({ date: "2026-09-05", rotationConfig });
  const rotation = selector.selectDailyVerse({ date: "2026-09-06", rotationConfig });

  assert.equal(legacy.verseId, 154);
  assert.equal(legacy.source, "legacy");
  assert.equal(rotation.verseId, 5);
  assert.equal(rotation.source, "rotation");
});

test("the first rotation verse follows the preceding calendar selection", () => {
  const previousDate = selector.addDaysToDateKey("2026-09-06", -1);
  const previous = selector.selectDailyVerse({ date: previousDate, rotationConfig });
  const current = selector.selectDailyVerse({ date: "2026-09-06", rotationConfig });

  assert.equal(previous.verseId, 154);
  assert.equal(current.verseId, 5);
});

test("invalid date insertions are rejected", () => {
  const invalidConfig = structuredClone(rotationConfig);
  invalidConfig.insertions["2026-12-20"] = 0;

  assert.equal(selector.validateDailyRotationConfig(invalidConfig).valid, false);
  assert.equal(selector.validateDailyRotationConfig(invalidConfig).invalidInsertions.length, 1);
  assert.equal(selector.selectDailyVerse({ date: "2026-12-20", rotationConfig: invalidConfig }).skipReason, "rotation-config-invalid");
});

test("Easter selects Verse 1 and leaves a different scheduled slot for the next date", () => {
  const easterConfig = {
    rotationStartDate: "2027-03-27",
    easterVerseId: 1,
    slots: [2, 3],
    reserved: {}
  };

  assert.equal(selector.selectDailyVerse({ date: "2027-03-27", rotationConfig: easterConfig }).verseId, 2);
  assert.equal(selector.selectDailyVerse({ date: "2027-03-28", rotationConfig: easterConfig }).verseId, 1);
  assert.equal(selector.selectDailyVerse({ date: "2027-03-29", rotationConfig: easterConfig }).verseId, 3);
  assert.equal(selector.getGregorianEasterDateKey(2026), "2026-04-05");
  assert.equal(selector.getGregorianEasterDateKey(2027), "2027-03-28");
  assert.match(selector.getGregorianEasterDateKey(2037), /^2037-\d{2}-\d{2}$/);
});

test("Easter DV1–DV50 use the full 50-day window and pause ordinary slots", () => {
  const beforeEaster = selector.selectDailyVerse({ date: "2027-03-27", rotationConfig });
  const easterSunday = selector.selectDailyVerse({ date: "2027-03-28", rotationConfig });
  const easterMonday = selector.selectDailyVerse({ date: "2027-03-29", rotationConfig });
  const pentecost = selector.selectDailyVerse({ date: "2027-05-16", rotationConfig });
  const afterEaster = selector.selectDailyVerse({ date: "2027-05-17", rotationConfig });

  assert.equal(beforeEaster.verseId, 71);
  assert.equal(easterSunday.verseId, 1);
  assert.equal(easterSunday.source, "easter");
  assert.equal(easterMonday.verseId, 2);
  assert.equal(pentecost.verseId, 50);
  assert.equal(pentecost.source, "easter");
  assert.equal(afterEaster.verseId, 107);
  assert.equal(afterEaster.rotationSlotIndex, beforeEaster.rotationSlotIndex + 1);

  const easterIds = [];
  for (let offset = 0; offset < 50; offset += 1) {
    const date = selector.addDaysToDateKey("2027-03-28", offset);
    const selection = selector.selectDailyVerse({ date, rotationConfig });
    assert.equal(selection.verseId, offset + 1, `${date} should select DV${offset + 1}`);
    easterIds.push(selection.verseId);
  }
  assert.equal(new Set(easterIds).size, 50);
});

test("website and notification selection agree during the Easter DV1–DV50 sequence", () => {
  const rotationConfigPath = fileURLToPath(new URL("../data/daily/verse-rotation.json", import.meta.url));
  const originalReadFileSync = fs.readFileSync;
  fs.readFileSync = function (filePath, ...args) {
    if (path.resolve(String(filePath)) === rotationConfigPath) return JSON.stringify(rotationConfig);
    return originalReadFileSync.call(this, filePath, ...args);
  };

  try {
    for (const [date, expectedVerseId] of [["2027-03-28", 1], ["2027-03-29", 2], ["2027-05-16", 50]]) {
      const websiteSelection = selector.selectDailyVerse({ date, rotationConfig });
      const notificationSelection = core.getDailyVerseForNotification({}, makeTorontoNoonUtc(date));
      assert.equal(websiteSelection.verseId, expectedVerseId);
      assert.equal(notificationSelection.day, websiteSelection.verseId);
      assert.equal(notificationSelection.verse?.day, expectedVerseId);
      assert.ok(notificationSelection.selectedVerseId);
    }
  } finally {
    fs.readFileSync = originalReadFileSync;
  }
});

test("Netlify uses the shared selector and resolves rotation Verse 5", () => {
  const selection = core.getCurrentDailyVerse(makeTorontoNoonUtc("2026-09-06"));

  assert.equal(selection.selectionSource, "rotation");
  assert.equal(selection.day, 5);
  assert.equal(selection.selectedVerseId, "daily-2026-04-09");
  assert.equal(selection.skipReason, null);
});

test("a verse missing from its controlled data fixture remains an explicit notification skip", () => {
  const dailyFileNames = [
    "daily-1-30.json",
    "daily-31-60.json",
    "daily-61-90.json",
    "daily-91-120.json",
    "daily-121-150.json",
    "daily-151-180.json"
  ];
  const fixtureRecords = dailyFileNames.flatMap(fileName => {
    const filePath = fileURLToPath(new URL(`../data/daily/${fileName}`, import.meta.url));
    const data = JSON.parse(readFileSync(filePath, "utf8"));
    return (Array.isArray(data?.verses) ? data.verses : []).map(verse => ({ filePath, verse }));
  });
  const fixtureRecord = fixtureRecords.find(({ verse }) => Number.isInteger(Number(verse.day)));
  assert.ok(fixtureRecord, "the controlled fixture needs an existing verse record to remove");

  const originalReadFileSync = fs.readFileSync;
  let controlledFileWasRead = false;
  fs.readFileSync = function (filePath, ...args) {
    if (path.resolve(String(filePath)) === fixtureRecord.filePath) {
      controlledFileWasRead = true;
      const data = JSON.parse(originalReadFileSync.call(this, filePath, ...args));
      const originalCount = data.verses.length;
      data.verses = data.verses.filter(verse => Number(verse.day) !== Number(fixtureRecord.verse.day));
      assert.equal(data.verses.length, originalCount - 1, "the fixture record should be removed exactly once");
      return JSON.stringify(data);
    }

    return originalReadFileSync.call(this, filePath, ...args);
  };

  let selection;
  try {
    selection = core.getDailyVerseSelectionById(fixtureRecord.verse.day);
  } finally {
    fs.readFileSync = originalReadFileSync;
  }

  assert.equal(controlledFileWasRead, true);
  assert.equal(selection.verse, null);
  assert.equal(selection.skipReason, "rotation-verse-content-not-found");
});

test("a local dry run uses the rotation result without contacting OneSignal", async () => {
  process.env.NODE_ENV = "test";
  process.env.DAILY_VERSE_LOCAL_TEST = "true";
  process.env.SITE_URL = "https://example.com";

  const result = await core.sendDailyVerseNotification({
    source: "manual-test",
    force: true,
    localDryRun: true,
    language: "en",
    now: makeTorontoNoonUtc("2026-09-06")
  });

  assert.equal(result.dryRun, true);
  assert.equal(result.day, 5);
  assert.equal(result.expectedDateKey, "2026-09-06");
});
