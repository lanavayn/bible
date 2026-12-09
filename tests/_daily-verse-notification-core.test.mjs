import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const fs = require("node:fs");
const path = require("node:path");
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

test("approved rotation has the expected unique verse and reserved positions", () => {
  const validation = selector.validateRotationConfig(rotationConfig);
  const verseIds = rotationConfig.slots.filter(Number.isInteger);

  assert.equal(validation.valid, true);
  assert.equal(validation.positionCount, 170);
  assert.equal(validation.verseCount, 155);
  assert.equal(validation.reservedCount, 15);
  assert.deepEqual(validation.duplicateVerseIds, []);
  assert.equal(verseIds.includes(1), false);
  assert.equal(verseIds.includes(50), false);
  assert.equal(verseIds.includes(55), true);
  assert.equal(verseIds.includes(88), true);

  for (const verseId of [150, 151, 152, 153, 154]) {
    assert.equal(verseIds.includes(verseId), true);
  }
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

test("an empty reserved slot skips forward without repeating a verse", () => {
  const emptyConfig = structuredClone(rotationConfig);
  emptyConfig.rotationStartDate = "2027-01-01";
  emptyConfig.slots = [21, "RESERVED_01", 22, 23];
  emptyConfig.reserved.RESERVED_01 = null;

  assert.equal(selector.selectDailyVerse({ date: "2027-01-01", rotationConfig: emptyConfig }).verseId, 21);
  assert.equal(selector.selectDailyVerse({ date: "2027-01-02", rotationConfig: emptyConfig }).verseId, 22);
  assert.equal(selector.selectDailyVerse({ date: "2027-01-03", rotationConfig: emptyConfig }).verseId, 23);
});

test("an assigned reserved slot is selected only from its activation date", () => {
  const assignedConfig = structuredClone(rotationConfig);
  assignedConfig.rotationStartDate = "2027-01-01";
  assignedConfig.slots = [21, "RESERVED_01", 22, 23];
  assignedConfig.reserved.RESERVED_01 = { verseId: 9999, activeFrom: "2027-01-02" };

  assert.equal(selector.selectDailyVerse({ date: "2027-01-01", rotationConfig: assignedConfig }).verseId, 21);
  assert.equal(selector.selectDailyVerse({ date: "2027-01-02", rotationConfig: assignedConfig }).verseId, 9999);
  assert.equal(selector.selectDailyVerse({ date: "2027-01-03", rotationConfig: assignedConfig }).verseId, 22);
});

test("Easter selects Verse 1 without consuming a normal rotation slot", () => {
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
