import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const crypto = require("node:crypto");
const selector = require("../js/daily-verse-selector.js");
const rotationConfig = JSON.parse(
  readFileSync(new URL("../data/questions/question-rotation.json", import.meta.url), "utf8")
);

const questionFiles = [
  "question-1-30.json",
  "question-31-60.json",
  "question-61-90.json",
  "question-91-120.json",
  "question-121-150.json"
];
const questions = questionFiles.flatMap(fileName => {
  const data = JSON.parse(readFileSync(new URL(`../data/questions/${fileName}`, import.meta.url), "utf8"));
  return Array.isArray(data.questions) ? data.questions : [];
});

test("Question rotation uses numeric slots and dated insertions without reserved markers", () => {
  const validation = selector.validateQuestionInsertionConfig(rotationConfig);
  const duplicateIds = [...new Set(rotationConfig.slots.filter((id, index, ids) => ids.indexOf(id) !== index))];
  const scheduledIds = new Set([...rotationConfig.slots, ...Object.values(rotationConfig.insertions)]);

  assert.equal(validation.valid, true);
  assert.equal(rotationConfig.slots.every(Number.isInteger), true);
  assert.equal(Object.hasOwn(rotationConfig, "reserved"), false);
  assert.equal(duplicateIds.length > 0, true, "the existing ordinary sequence includes planned repeats");
  for (let questionId = 1; questionId <= 130; questionId += 1) {
    assert.equal(scheduledIds.has(questionId), true, `Question ${questionId} should remain scheduled`);
  }
  assert.deepEqual(rotationConfig.insertions, {
    "2026-12-20": 125,
    "2026-12-31": 126,
    "2027-01-11": 129,
    "2027-01-22": 130,
    "2027-04-15": 127,
    "2027-04-26": 118,
    "2027-05-07": 128
  });
});

test("legacy Question 118 is followed by the first approved rotation question", () => {
  const legacyQuestionId = Math.floor(
    (Date.parse("2026-09-04T00:00:00.000Z") - Date.parse("2026-05-10T00:00:00.000Z")) / 86400000
  ) + 1;
  const rotation = selector.selectQuestionRotation({ date: "2026-09-05", rotationConfig });
  const nextRotation = selector.selectQuestionRotation({ date: "2026-09-06", rotationConfig });

  assert.equal(legacyQuestionId, 118);
  assert.equal(rotation.questionId, 8);
  assert.equal(rotation.source, "rotation");
  assert.equal(nextRotation.questionId, 75);
});

test("past question selections through Dec 19 remain unchanged", () => {
  const selections = [];
  for (let date = rotationConfig.rotationStartDate; date <= "2026-12-19"; date = selector.addDaysToDateKey(date, 1)) {
    const selection = selector.selectQuestionRotation({ date, rotationConfig });
    selections.push([date, selection.questionId, selection.source]);
  }

  const fingerprint = crypto.createHash("sha256").update(JSON.stringify(selections)).digest("hex");
  assert.equal(selections.length, 106);
  assert.equal(fingerprint, "80256568608554815b9c0cb199580381f8ee4e52931cb968352efcb34e5ab2bd");
});

test("dated questions pause the ordinary queue and keep their assigned dates", () => {
  const dec19 = selector.selectQuestionRotation({ date: "2026-12-19", rotationConfig });
  const dec20 = selector.selectQuestionRotation({ date: "2026-12-20", rotationConfig });
  const dec21 = selector.selectQuestionRotation({ date: "2026-12-21", rotationConfig });
  const dec22 = selector.selectQuestionRotation({ date: "2026-12-22", rotationConfig });
  const dec31 = selector.selectQuestionRotation({ date: "2026-12-31", rotationConfig });
  const jan1 = selector.selectQuestionRotation({ date: "2027-01-01", rotationConfig });

  assert.equal(dec19.questionId, 86);
  assert.equal(dec20.questionId, 125);
  assert.equal(dec20.source, "insertion");
  assert.equal(dec21.questionId, 63);
  assert.equal(dec22.questionId, 7);
  assert.equal(dec20.rotationSlotIndex, dec21.rotationSlotIndex);
  assert.equal(dec22.rotationSlotIndex, dec21.rotationSlotIndex + 1);
  assert.equal(dec31.questionId, 126);
  assert.equal(dec31.source, "insertion");
  assert.equal(jan1.questionId, 100);

  for (const [date, questionId] of [
    ["2027-01-11", 129],
    ["2027-01-22", 130],
    ["2027-04-15", 127],
    ["2027-04-26", 118],
    ["2027-05-07", 128]
  ]) {
    const inserted = selector.selectQuestionRotation({ date, rotationConfig });
    assert.equal(inserted.questionId, questionId, `${date} should select Question ${questionId}`);
    assert.equal(inserted.source, "insertion");
  }

  const nearInsertions = [dec19.questionId, dec20.questionId, dec21.questionId, dec22.questionId];
  assert.equal(new Set(nearInsertions).size, nearInsertions.length);
});

test("question insertions follow the America/Toronto calendar date", () => {
  const beforeTorontoMidnight = selector.selectQuestionRotation({
    date: new Date("2026-12-20T04:59:59.000Z"),
    rotationConfig
  });
  const atTorontoMidnight = selector.selectQuestionRotation({
    date: new Date("2026-12-20T05:00:00.000Z"),
    rotationConfig
  });

  assert.equal(beforeTorontoMidnight.dateKey, "2026-12-19");
  assert.equal(beforeTorontoMidnight.questionId, 86);
  assert.equal(atTorontoMidnight.dateKey, "2026-12-20");
  assert.equal(atTorontoMidnight.questionId, 125);
  assert.equal(atTorontoMidnight.source, "insertion");
});

test("inserted question records contain Russian and English content", () => {
  const insertedIds = new Set(Object.values(rotationConfig.insertions));
  for (const questionId of insertedIds) {
    const question = questions.find(record => Number(record.day) === questionId);
    assert.ok(question, `Question ${questionId} should have a data record`);
    for (const field of ["topic_ru", "topic_en", "question_ru", "question_en", "text_ru", "text_en"]) {
      assert.equal(typeof question[field], "string", `Question ${questionId} should include ${field}`);
      assert.notEqual(question[field].trim(), "", `Question ${questionId} should include ${field}`);
    }
  }
});

test("inserted questions remain available in the Question of the Day search", () => {
  const source = readFileSync(new URL("../js/question-of-day.js", import.meta.url), "utf8");
  assert.match(source, /Object\.values\(rotationConfig\.insertions\s*\|\|\s*\{\}\)/);
});

test("invalid insertion configurations are rejected", () => {
  const invalidConfig = structuredClone(rotationConfig);
  invalidConfig.insertions["2026-12-20"] = 0;

  assert.equal(selector.validateQuestionInsertionConfig(invalidConfig).valid, false);
  assert.equal(selector.validateQuestionInsertionConfig(invalidConfig).invalidInsertions.length, 1);
  assert.equal(selector.selectQuestionRotation({ date: "2026-12-20", rotationConfig: invalidConfig }).skipReason, "rotation-config-invalid");
});

test("empty question sequences and string placeholders are rejected", () => {
  const base = { rotationStartDate: "2027-01-01", insertions: {}, slots: [1] };

  assert.equal(selector.validateQuestionInsertionConfig({ ...base, rotationStartDate: "" }).valid, false);
  assert.equal(selector.validateQuestionInsertionConfig({ ...base, slots: [] }).valid, false);
  assert.equal(selector.validateQuestionInsertionConfig({ ...base, slots: ["RESERVED_99"] }).valid, false);
});
