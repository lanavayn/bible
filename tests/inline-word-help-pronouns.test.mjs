import test from "node:test";
import assert from "node:assert/strict";
import { addInlineWordHelp } from "../js/inline-word-help.js";

const classes = {
  button: "test-help-btn",
  inline: "test-help-inline",
  box: "test-help-box",
  close: "test-help-close"
};

function hasHelpImmediatelyAfter(html, phrase) {
  const escapedPhrase = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${escapedPhrase}<button class="footer-help-btn`).test(html);
}

test("personal and possessive pronouns do not receive inline help in either language", () => {
  const examples = [
    {
      lang: "ru",
      text: "Ты Твой Твоя Твоё Твои Тебя Тебе Тобой твой твоя твои тебя тебе тобой",
      phrases: ["Ты", "Твой", "Твоя", "Твоё", "Твои", "Тебя", "Тебе", "Тобой", "твой", "твоя", "твои", "тебя", "тебе", "тобой"]
    },
    {
      lang: "en",
      text: "I me my mine we us our ours you your yours he him his she her hers it its they them their theirs",
      phrases: ["I", "me", "my", "mine", "we", "us", "our", "ours", "you", "your", "yours", "he", "him", "his", "she", "her", "hers", "it", "its", "they", "them", "their", "theirs"]
    }
  ];

  for (const { lang, text, phrases } of examples) {
    const html = addInlineWordHelp(text, { lang, includeQuestionTerms: true, classes });
    for (const phrase of phrases) {
      assert.equal(hasHelpImmediatelyAfter(html, phrase), false, `${lang} pronoun ${phrase} should not receive an information icon`);
    }
  }
});

test("existing biblical-term help remains available", () => {
  const ru = addInlineWordHelp("спасение", { lang: "ru", classes });
  const en = addInlineWordHelp("salvation", { lang: "en", classes });

  assert.match(ru, /<button class="footer-help-btn test-help-btn/);
  assert.match(en, /<button class="footer-help-btn test-help-btn/);
  assert.match(ru, /aria-label="Подробнее о слове «спасение»"/);
  assert.match(en, /aria-label="More about salvation"/);
});
