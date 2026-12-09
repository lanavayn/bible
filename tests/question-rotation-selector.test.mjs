import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const selector = require("../js/daily-verse-selector.js");
const rotationConfig = JSON.parse(
  readFileSync(new URL("../data/questions/question-rotation.json", import.meta.url), "utf8")
);

test("approved Question rotation accepts repeated IDs and reports configured positions", () => {
  const validation = selector.validateRotationConfig(rotationConfig);
  const questionIds = rotationConfig.slots.filter(Number.isInteger);
  const reservedSlots = rotationConfig.slots.filter(slot => typeof slot === "string");
  const duplicateIds = [...new Set(questionIds.filter((id, index) => questionIds.indexOf(id) !== index))];

  assert.equal(validation.valid, true);
  assert.equal(validation.positionCount, rotationConfig.slots.length);
  assert.equal(validation.contentCount, questionIds.length);
  assert.equal(validation.reservedCount, reservedSlots.length);
  assert.deepEqual(validation.duplicateContentIds, duplicateIds);
  assert.equal(duplicateIds.length > 0, true);
  assert.equal(new Set(questionIds).size > 0, true);
  assert.equal(reservedSlots.every(slot => Object.hasOwn(rotationConfig.reserved, slot)), true);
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

test("an empty Question reserved slot skips to the next normal question", () => {
  const emptyConfig = structuredClone(rotationConfig);
  emptyConfig.rotationStartDate = "2027-01-01";
  emptyConfig.slots = [21, "RESERVED_20", 22, 23];
  emptyConfig.reserved.RESERVED_20 = null;

  assert.equal(selector.selectQuestionRotation({ date: "2027-01-01", rotationConfig: emptyConfig }).questionId, 21);
  assert.equal(selector.selectQuestionRotation({ date: "2027-01-02", rotationConfig: emptyConfig }).questionId, 22);
  assert.equal(selector.selectQuestionRotation({ date: "2027-01-03", rotationConfig: emptyConfig }).questionId, 23);
});

test("an assigned Question reserved slot is used from its activation date", () => {
  const assignedConfig = structuredClone(rotationConfig);
  assignedConfig.rotationStartDate = "2027-01-01";
  assignedConfig.slots = [21, "RESERVED_20", 22, 23];
  assignedConfig.reserved.RESERVED_20 = { questionId: 9999, activeFrom: "2027-01-02" };

  assert.equal(selector.selectQuestionRotation({ date: "2027-01-01", rotationConfig: assignedConfig }).questionId, 21);
  assert.equal(selector.selectQuestionRotation({ date: "2027-01-02", rotationConfig: assignedConfig }).questionId, 9999);
  assert.equal(selector.selectQuestionRotation({ date: "2027-01-03", rotationConfig: assignedConfig }).questionId, 22);
});

test("repeated IDs and dynamically added reserved slots are valid rotation positions", () => {
  const dynamicConfig = {
    rotationStartDate: "2027-01-01",
    slots: [7, 7, "RESERVED_20", 8, 8, "RESERVED_21"],
    reserved: {
      RESERVED_20: { questionId: 9, activeFrom: "2027-01-03" },
      RESERVED_21: null
    }
  };
  const validation = selector.validateRotationConfig(dynamicConfig);

  assert.equal(validation.valid, true);
  assert.equal(validation.positionCount, dynamicConfig.slots.length);
  assert.equal(validation.contentCount, dynamicConfig.slots.filter(Number.isInteger).length);
  assert.equal(validation.reservedCount, 2);
  assert.deepEqual(validation.duplicateContentIds, [7, 8]);
  assert.equal(selector.selectQuestionRotation({ date: "2027-01-01", rotationConfig: dynamicConfig }).questionId, 7);
  assert.equal(selector.selectQuestionRotation({ date: "2027-01-02", rotationConfig: dynamicConfig }).questionId, 7);
  assert.equal(selector.selectQuestionRotation({ date: "2027-01-03", rotationConfig: dynamicConfig }).questionId, 9);
});

test("missing dates, empty arrays, and unknown reserved slots remain invalid", () => {
  const base = { rotationStartDate: "2027-01-01", slots: [1], reserved: {} };

  assert.equal(selector.validateRotationConfig({ ...base, rotationStartDate: "" }).valid, false);
  assert.equal(selector.validateRotationConfig({ ...base, slots: [] }).valid, false);
  assert.equal(selector.validateRotationConfig({ ...base, slots: ["RESERVED_99"] }).valid, false);
});
