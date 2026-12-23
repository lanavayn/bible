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
const isaiah714 = { book: "isaiah", chapter: 7, verse: "14" };
const isaiah906 = { book: "isaiah", chapter: 9, verse: "6" };

test("Isaiah 7:14 gets the Russian help for Immanuel", () => {
  const ru = addInlineWordHelp("Еммануил.", {
    lang: "ru",
    verseRef: isaiah714,
    classes
  });

  assert.match(ru, /Еммануил<button class="footer-help-btn test-help-btn/);
  assert.match(ru, /aria-label="Подробнее об имени «Еммануил»"/);
  assert.match(ru, /Еммануил — «с нами Бог»\. Это имя указывает на Иисуса Христа \(Матфея 1:23\)\./);
  assert.equal((ru.match(/footer-help-btn test-help-btn/g) || []).length, 1);
});

test("Isaiah 7:14 gets the English help for Immanuel", () => {
  const en = addInlineWordHelp("Immanuel.", {
    lang: "en",
    verseRef: isaiah714,
    classes
  });

  assert.match(en, /Immanuel<button class="footer-help-btn test-help-btn/);
  assert.match(en, /aria-label="More about the name “Immanuel”"/);
  assert.match(en, /Immanuel means “God with us\.” This name points to Jesus Christ \(Matthew 1:23\)\./);
  assert.equal((en.match(/footer-help-btn test-help-btn/g) || []).length, 1);
});

test("the Immanuel help is limited to Russian Isaiah 7:14", () => {
  for (const verseRef of [
    { book: "isaiah", chapter: 7, verse: "13" },
    { book: "isaiah", chapter: 7, verse: "15" },
    { book: "matthew", chapter: 1, verse: "23" }
  ]) {
    const html = addInlineWordHelp("Еммануил", { lang: "ru", verseRef, classes });
    assert.doesNotMatch(html, /Подробнее об имени «Еммануил»/);
  }

  for (const verseRef of [
    { book: "isaiah", chapter: 7, verse: "13" },
    { book: "isaiah", chapter: 7, verse: "15" },
    { book: "matthew", chapter: 1, verse: "23" }
  ]) {
    const html = addInlineWordHelp("Immanuel", { lang: "en", verseRef, classes });
    assert.doesNotMatch(html, /More about the name “Immanuel”/);
  }
});

test("English Isaiah 7:14 suppresses only the common Lord help and keeps Immanuel help", () => {
  const isaiah714Text = "Therefore the Lord himself will give you a sign. The child will be called Immanuel.";
  const isaiah714Html = addInlineWordHelp(isaiah714Text, {
    lang: "en",
    verseRef: isaiah714,
    classes
  });

  assert.doesNotMatch(isaiah714Html, /aria-label="More about LORD"/);
  assert.match(isaiah714Html, /Immanuel<button class="footer-help-btn test-help-btn/);
  assert.match(isaiah714Html, /More about the name “Immanuel”/);

  const otherOldTestamentVerse = addInlineWordHelp("The Lord is my shepherd.", {
    lang: "en",
    verseRef: { book: "psalms", chapter: 23, verse: "1" },
    classes
  });
  assert.match(otherOldTestamentVerse, /aria-label="More about LORD"/);
  assert.match(otherOldTestamentVerse, /personal name, Yahweh/);
});

test("Isaiah 9:6 gets the Russian help for the phrase about authority on the shoulders", () => {
  const ru = addInlineWordHelp("владычество на раменах Его;", {
    lang: "ru",
    verseRef: isaiah906,
    classes
  });

  assert.match(ru, /владычество на раменах Его<button class="footer-help-btn test-help-btn/);
  assert.match(ru, /aria-label="Подробнее о выражении «владычество на раменах Его»"/);
  assert.match(ru, /«Владычество на раменах Его» означает, что Христу принадлежит власть\. «Рамена» — плечи\./);
  assert.equal((ru.match(/footer-help-btn test-help-btn/g) || []).length, 1);
});

test("the Isaiah 9:6 help appears only for that Russian phrase and verse", () => {
  const otherRefs = [
    { book: "isaiah", chapter: 9, verse: "5" },
    { book: "isaiah", chapter: 9, verse: "7" },
    { book: "micah", chapter: 5, verse: "2" }
  ];

  for (const verseRef of otherRefs) {
    const html = addInlineWordHelp("владычество на раменах Его", {
      lang: "ru",
      verseRef,
      classes
    });
    assert.doesNotMatch(html, /Подробнее о выражении «владычество на раменах Его»/);
  }

  const english = addInlineWordHelp("authority on his shoulders", {
    lang: "en",
    verseRef: isaiah906,
    classes
  });
  assert.doesNotMatch(english, /footer-help-btn test-help-btn/);
});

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
