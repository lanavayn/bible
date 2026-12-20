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

test("the active question queue contains each of the 130 questions exactly once", () => {
  const validation = selector.validateQuestionRotationConfig(rotationConfig);
  assert.equal(validation.valid, true);
  assert.equal(rotationConfig.slots.length, 130);
  assert.deepEqual([...rotationConfig.slots].sort((a, b) => a - b), Array.from({ length: 130 }, (_, i) => i + 1));
  assert.equal(Object.hasOwn(rotationConfig, "insertions"), false);
  assert.equal(Object.hasOwn(rotationConfig, "reserved"), false);
  assert.equal(rotationConfig.slots.some(slot => typeof slot !== "number"), false);
  assert.equal(/RESERVED|reserved|insertions/.test(JSON.stringify(rotationConfig)), false);
});

test("historical Question of the Day selections and dates remain unchanged", () => {
  const selections = Object.entries(rotationConfig.history)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, questionId]) => [date, selector.selectQuestionRotation({ date, rotationConfig }).questionId, "rotation"]);

  assert.equal(selections.length, 106);
  const fingerprint = crypto.createHash("sha256").update(JSON.stringify(selections)).digest("hex");
  assert.equal(fingerprint, "80256568608554815b9c0cb199580381f8ee4e52931cb968352efcb34e5ab2bd");
  assert.equal(selector.selectQuestionRotation({ date: "2026-09-05", rotationConfig }).questionId, 8);
  assert.equal(selector.selectQuestionRotation({ date: "2026-12-19", rotationConfig }).questionId, 86);
});

test("the clean cycle starts Dec 20, wraps after 130 unique daily selections", () => {
  const first = selector.selectQuestionRotation({ date: "2026-12-20", rotationConfig });
  const second = selector.selectQuestionRotation({ date: "2026-12-21", rotationConfig });
  const last = selector.selectQuestionRotation({ date: "2027-04-28", rotationConfig });
  const nextCycle = selector.selectQuestionRotation({ date: "2027-04-29", rotationConfig });

  assert.equal(first.questionId, 125);
  assert.equal(second.questionId, 63);
  assert.equal(last.questionId, rotationConfig.slots.at(-1));
  assert.equal(nextCycle.questionId, first.questionId);
  assert.equal(first.rotationSlotIndex, 0);
  assert.equal(last.rotationSlotIndex, 129);
  assert.equal(nextCycle.rotationSlotIndex, 0);
});

test("Toronto local date selects the question at midnight across standard and daylight time", () => {
  const beforeWinterMidnight = selector.selectQuestionRotation({ date: new Date("2026-12-20T04:59:59.000Z"), rotationConfig });
  const atWinterMidnight = selector.selectQuestionRotation({ date: new Date("2026-12-20T05:00:00.000Z"), rotationConfig });
  const beforeSummerMidnight = selector.selectQuestionRotation({ date: new Date("2027-06-01T03:59:59.000Z"), rotationConfig });
  const atSummerMidnight = selector.selectQuestionRotation({ date: new Date("2027-06-01T04:00:00.000Z"), rotationConfig });

  assert.equal(beforeWinterMidnight.dateKey, "2026-12-19");
  assert.equal(beforeWinterMidnight.questionId, 86);
  assert.equal(atWinterMidnight.dateKey, "2026-12-20");
  assert.equal(atWinterMidnight.questionId, 125);
  assert.equal(beforeSummerMidnight.dateKey, "2027-05-31");
  assert.equal(atSummerMidnight.dateKey, "2027-06-01");
  assert.equal(atSummerMidnight.rotationSlotIndex, 33);
});

test("adding Question 131 after the second cycle begins preserves history and shifts the queue", () => {
  const before = date => selector.selectQuestionRotation({ date, rotationConfig }).questionId;
  const datesAlreadyShown = [];
  for (let date = rotationConfig.rotationStartDate; date < "2027-05-02"; date = selector.addDaysToDateKey(date, 1)) {
    datesAlreadyShown.push([date, before(date)]);
  }
  const updated = selector.addQuestionToRotation({
    questionId: 131,
    effectiveDate: "2027-05-02",
    rotationConfig
  });

  assert.equal(updated.valid, true);
  const updatedConfig = updated.rotationConfig;
  assert.equal(before("2027-04-29"), 125);
  assert.equal(before("2027-04-30"), 63);
  assert.equal(before("2027-05-01"), 7);
  assert.equal(before("2027-05-02"), 93);
  assert.equal(before("2027-05-03"), 34);

  for (const [date, priorQuestionId] of datesAlreadyShown) {
    assert.equal(selector.selectQuestionRotation({ date, rotationConfig: updatedConfig }).questionId, priorQuestionId, `${date} must remain unchanged`);
    assert.equal(updatedConfig.history[date], priorQuestionId, `${date} must be archived`);
  }
  assert.equal(updatedConfig.rotationStartDate, "2027-04-29");
  assert.equal(selector.selectQuestionRotation({ date: "2027-05-01", rotationConfig: updatedConfig }).questionId, 7);
  assert.equal(selector.selectQuestionRotation({ date: "2027-05-02", rotationConfig: updatedConfig }).questionId, 131);
  assert.equal(selector.selectQuestionRotation({ date: new Date("2027-05-02T03:59:59.000Z"), rotationConfig: updatedConfig }).questionId, 7);
  assert.equal(selector.selectQuestionRotation({ date: new Date("2027-05-02T04:00:00.000Z"), rotationConfig: updatedConfig }).questionId, 131);
  assert.equal(selector.selectQuestionRotation({ date: "2027-05-03", rotationConfig: updatedConfig }).questionId, 93);
  assert.equal(selector.selectQuestionRotation({ date: "2027-05-04", rotationConfig: updatedConfig }).questionId, 34);

  assert.equal(updatedConfig.slots.length, 131);
  assert.equal(new Set(updatedConfig.slots).size, 131);
  assert.deepEqual([...updatedConfig.slots].sort((a, b) => a - b), Array.from({ length: 131 }, (_, i) => i + 1));
  assert.deepEqual(updatedConfig.slots.slice(0, 5), [125, 63, 7, 131, 93]);

  const secondRound = [];
  for (let date = "2027-04-29"; date <= "2027-09-06"; date = selector.addDaysToDateKey(date, 1)) {
    secondRound.push(selector.selectQuestionRotation({ date, rotationConfig: updatedConfig }).questionId);
  }
  assert.equal(secondRound.length, 131);
  assert.equal(new Set(secondRound).size, 131);
  for (const id of [125, 63, 7]) {
    assert.equal(secondRound.filter(questionId => questionId === id).length, 1, `Question ${id} must occur once in the second round`);
  }
  assert.equal(selector.selectQuestionRotation({ date: "2027-09-06", rotationConfig: updatedConfig }).questionId, updatedConfig.slots.at(-1));
  assert.equal(selector.selectQuestionRotation({ date: "2027-09-07", rotationConfig: updatedConfig }).questionId, 125);
});

test("all scheduled questions have Russian and English records", () => {
  for (const questionId of rotationConfig.slots) {
    const question = questions.find(record => Number(record.day) === questionId);
    assert.ok(question, `Question ${questionId} should have a data record`);
    for (const field of ["question_ru", "question_en", "text_ru", "text_en"]) {
      assert.equal(typeof question[field], "string", `Question ${questionId} should include ${field}`);
      assert.notEqual(question[field].trim(), "", `Question ${questionId} should include ${field}`);
    }
    assert.equal(typeof (question.topic?.ru || question.topic_ru), "string", `Question ${questionId} should include Russian topic`);
    assert.equal(typeof (question.topic?.en || question.topic_en), "string", `Question ${questionId} should include English topic`);
  }
});

test("Question of the Day search uses the unique queue without insertion data", () => {
  const source = readFileSync(new URL("../js/question-of-day.js", import.meta.url), "utf8");
  assert.match(source, /rotationConfig\.slots\.filter\(Number\.isInteger\)/);
  assert.doesNotMatch(source, /rotationConfig\.insertions|RESERVED/);
});

test("invalid duplicate IDs and malformed history are rejected", () => {
  const duplicateConfig = { ...rotationConfig, slots: [...rotationConfig.slots, rotationConfig.slots[0]] };
  const malformedHistory = { ...rotationConfig, history: { "not-a-date": 1 } };

  assert.equal(selector.validateQuestionRotationConfig(duplicateConfig).valid, false);
  assert.equal(selector.validateQuestionRotationConfig(malformedHistory).valid, false);
  assert.equal(selector.selectQuestionRotation({ date: "2026-12-20", rotationConfig: duplicateConfig }).skipReason, "rotation-config-invalid");
  assert.equal(selector.addQuestionToRotation({ questionId: 125, effectiveDate: "2027-05-02", rotationConfig }).valid, false);
});
