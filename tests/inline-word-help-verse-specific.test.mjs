import test from "node:test";
import assert from "node:assert/strict";
import { addInlineWordHelp } from "../js/inline-word-help.js";

const classes = {
  button: "test-help-btn",
  inline: "test-help-inline",
  box: "test-help-box",
  close: "test-help-close"
};

const matthew1129 = { book: "matthew", chapter: 11, verse: "29" };

test("Matthew 11:29 gets the Russian and English yoke explanations", () => {
  const ru = addInlineWordHelp("Возьмите иго Мое на себя.", {
    lang: "ru",
    verseRef: matthew1129,
    classes
  });
  const en = addInlineWordHelp("Take my yoke upon you.", {
    lang: "en",
    verseRef: matthew1129,
    classes
  });

  assert.match(ru, /иго Мое<button class="footer-help-btn test-help-btn/);
  assert.match(ru, /aria-label="Подробнее о выражении «иго Мое»"/);
  assert.match(ru, /«Иго Мое» у Иисуса означает следовать Его учению и доверять Его руководству\./);
  assert.match(en, /my yoke<button class="footer-help-btn test-help-btn/);
  assert.match(en, /aria-label="More about the phrase “my yoke”"/);
  assert.match(en, /“My yoke” refers to following Jesus’ teaching and trusting His guidance\./);
});

test("the yoke explanations are limited to Matthew 11:29", () => {
  for (const verseRef of [
    { book: "matthew", chapter: 11, verse: "28" },
    { book: "matthew", chapter: 12, verse: "29" },
    { book: "mark", chapter: 11, verse: "29" }
  ]) {
    const ru = addInlineWordHelp("Возьмите иго Мое на себя.", {
      lang: "ru",
      verseRef,
      classes
    });
    const en = addInlineWordHelp("Take my yoke upon you.", {
      lang: "en",
      verseRef,
      classes
    });

    assert.doesNotMatch(ru, /aria-label="Подробнее о выражении «иго Мое»"/);
    assert.doesNotMatch(en, /aria-label="More about the phrase “my yoke”"/);
  }
});

test("the yoke explanations are not duplicated for Matthew 11:29", () => {
  const ru = addInlineWordHelp("Возьмите иго Мое на себя. Иго Мое благо.", {
    lang: "ru",
    verseRef: matthew1129,
    classes
  });
  const en = addInlineWordHelp("Take my yoke upon you. My yoke is easy.", {
    lang: "en",
    verseRef: matthew1129,
    classes
  });

  assert.equal((ru.match(/aria-label="Подробнее о выражении «иго Мое»"/g) || []).length, 1);
  assert.equal((en.match(/aria-label="More about the phrase “my yoke”"/g) || []).length, 1);
});
