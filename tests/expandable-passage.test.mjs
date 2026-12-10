import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  getExpandablePassageLabels,
  hasPassageOverflow,
  renderExpandablePassage,
  setExpandablePassageState
} from "../js/expandable-passage.js";

function makePassage() {
  const classes = new Set();
  const attributes = new Map([["aria-expanded", "false"]]);
  const label = { textContent: "Full text" };
  const chevron = { textContent: "⌄" };
  const toggle = {
    setAttribute(name, value) { attributes.set(name, value); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    focus() { globalThis.document.activeElement = toggle; },
    querySelector(selector) {
      if (selector === ".expandable-passage__toggle-label") return label;
      if (selector === ".expandable-passage__chevron") return chevron;
      return null;
    }
  };
  const passage = {
    dataset: {},
    classList: {
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    querySelector(selector) {
      return selector === ".expandable-passage__toggle" ? toggle : null;
    },
    querySelectorAll(selector) {
      return selector === ".footer-help-inline:not([hidden])" && passage.helpInline && !passage.helpInline.hidden
        ? [passage.helpInline]
        : [];
    }
  };

  return { passage, toggle, label, chevron, attributes };
}

test("passage controls are initially collapsed, accessible, and preserve inline verse content", () => {
  const verseHtml = '<a href="https://example.com/bible">Proverbs 3:1</a> <button aria-label="More info">i</button>';
  const markup = renderExpandablePassage(verseHtml, "en", "daily-verse-88-main");

  assert.match(markup, /aria-expanded="false"/);
  assert.match(markup, /aria-controls="daily-verse-88-main-content"/);
  assert.match(markup, /Full text/);
  assert.match(markup, /hidden/);
  assert.ok(markup.includes(verseHtml));
  assert.match(renderExpandablePassage(verseHtml, "en", "daily-verse-88-main"), /aria-expanded="false"/);
});

test("overflow is decided from rendered heights, with short passages remaining unclipped", () => {
  assert.equal(hasPassageOverflow(30, 30), false);
  assert.equal(hasPassageOverflow(32, 31), false);
  assert.equal(hasPassageOverflow(33, 31), true);
});

test("the preview clamp is three rendered lines", () => {
  const cssPath = fileURLToPath(new URL("../style.css", import.meta.url));
  const css = readFileSync(cssPath, "utf8");
  assert.match(css, /\.expandable-passage__content\s*\{[^}]*-webkit-line-clamp:\s*3;/s);
});

test("main passage reference and verse stay together in one inline clamp child", () => {
  for (const sourceUrl of ["../js/daily-verse.js", "../js/question-of-day.js"]) {
    const source = readFileSync(new URL(sourceUrl, import.meta.url), "utf8");
    assert.match(
      source,
      /renderExpandablePassage\(`<span class="daily-main-verse-line-anchor">\$\{verseReferenceInlineHtml\}\$\{mainVerseHtml\}<\/span>`,/s,
      `${sourceUrl} should keep the reference and verse text in one inline child`
    );
  }
});

test("mobile WebKit main references can wrap naturally inside the passage clamp", () => {
  const cssPath = fileURLToPath(new URL("../style.css", import.meta.url));
  const css = readFileSync(cssPath, "utf8");
  assert.match(
    css,
    /@media\s*\(max-width:\s*768px\)\s*\{\s*@supports\s*\(-webkit-touch-callout:\s*none\)\s*\{\s*\.expandable-passage--main\s+\.daily-verse-inline-reference\s*\{[^}]*display:\s*inline;[^}]*white-space:\s*normal;/s
  );
});

test("Android touch viewports get extra right clearance for the fixed scroll button", () => {
  const cssPath = fileURLToPath(new URL("../style.css", import.meta.url));
  const css = readFileSync(cssPath, "utf8");
  assert.match(
    css,
    /@media\s*\(max-width:\s*480px\)\s*and\s*\(pointer:\s*coarse\)\s*and\s*\(hover:\s*none\)\s*\{\s*@supports\s+not\s*\(-webkit-touch-callout:\s*none\)\s*\{\s*#scrollTopBtn\s*\{[^}]*right:\s*32px;/s
  );
});

test("Russian and English controls use the requested labels and chevrons", () => {
  assert.deepEqual(getExpandablePassageLabels("ru", false), { text: "Полностью", chevron: "⌄" });
  assert.deepEqual(getExpandablePassageLabels("ru", true), { text: "Свернуть", chevron: "⌃" });
  assert.deepEqual(getExpandablePassageLabels("en", false), { text: "Full text", chevron: "⌄" });
  assert.deepEqual(getExpandablePassageLabels("en", true), { text: "Show less", chevron: "⌃" });
});

test("passages expand and collapse independently with matching aria state", () => {
  const first = makePassage();
  const second = makePassage();

  setExpandablePassageState(first.passage, true, "ru");
  assert.equal(first.passage.classList.contains("is-expanded"), true);
  assert.equal(first.attributes.get("aria-expanded"), "true");
  assert.equal(first.label.textContent, "Свернуть");
  assert.equal(first.chevron.textContent, "⌃");
  assert.equal(second.passage.classList.contains("is-expanded"), false);
  assert.equal(second.attributes.get("aria-expanded"), "false");

  setExpandablePassageState(first.passage, false, "en");
  assert.equal(first.passage.classList.contains("is-expanded"), false);
  assert.equal(first.attributes.get("aria-expanded"), "false");
  assert.equal(first.label.textContent, "Full text");
  assert.equal(first.chevron.textContent, "⌄");
});

test("Question 128 main and supporting passages each receive independent controls", async () => {
  const { addInlineWordHelp } = await import("../js/inline-word-help.js");
  const filePath = fileURLToPath(new URL("../data/questions/question-121-150.json", import.meta.url));
  const questions = JSON.parse(readFileSync(filePath, "utf8")).questions;
  const question = questions.find(item => item.day === 128);
  assert.ok(question, "Question 128 should be present for the Matthew 6:9–13 example");

  const passages = [
    { id: "question-128-main", ru: question.text_ru, en: question.text_en, verseRef: question.verse_ref },
    ...question.related.map((item, index) => ({
      id: `question-128-related-${index}`,
      ru: item.text_ru,
      en: item.text_en,
      verseRef: item.verse_ref
    }))
  ];
  const makeVerseHtml = (passage, language) => addInlineWordHelp(passage[language], {
    lang: language,
    verseRef: passage.verseRef,
    includeQuestionTerms: true,
    classes: {
      button: "question-creation-help-btn",
      inline: "question-creation-help-inline",
      box: "daily-help-box",
      close: "question-creation-help-close"
    }
  });
  const ruMarkup = passages.map(passage => renderExpandablePassage(makeVerseHtml(passage, "ru"), "ru", passage.id)).join("");
  const enMarkup = passages.map(passage => renderExpandablePassage(makeVerseHtml(passage, "en"), "en", passage.id)).join("");

  assert.equal(passages.length, question.related.length + 1);
  assert.equal((ruMarkup.match(/aria-controls=/g) || []).length, passages.length);
  assert.equal((enMarkup.match(/aria-controls=/g) || []).length, passages.length);
  assert.match(ruMarkup, /Полностью/);
  assert.match(enMarkup, /Full text/);
  assert.ok(ruMarkup.includes("Молитесь же так"));
  assert.ok(enMarkup.includes("Pray like this"));
  assert.match(ruMarkup, /question-creation-help-btn/, "the inline information popup remains inside the collapsible passage");
});

test("Question 70's short Psalm passage stays control-free with its inline popup open or closed", async () => {
  const { initExpandablePassages } = await import("../js/expandable-passage.js");
  const { addInlineWordHelp } = await import("../js/inline-word-help.js");
  const q70File = fileURLToPath(new URL("../data/questions/question-61-90.json", import.meta.url));
  const question70 = JSON.parse(readFileSync(q70File, "utf8")).questions.find(item => item.day === 70);
  assert.equal(question70.reference_ru, "Псалом 145:5");
  assert.match(question70.text_ru, /Блажен/);
  const q70TextWithHelp = addInlineWordHelp(question70.text_ru, {
    lang: "ru",
    verseRef: question70.verse_ref_lang.ru,
    includeQuestionTerms: true,
    classes: {
      button: "question-creation-help-btn",
      inline: "question-creation-help-inline",
      box: "daily-help-box",
      close: "question-creation-help-close"
    }
  });
  assert.match(q70TextWithHelp, /footer-help-btn/);
  const oldGlobals = Object.fromEntries(["document", "window", "ResizeObserver", "requestAnimationFrame"]
    .map(key => [key, globalThis[key]]));
  const resizeListeners = new Map();
  const makeMeasuredPassage = (previewHeight, fullHeight, focusTop = null) => {
    const state = makePassage();
    const classes = state.passage.classList;
    const focusAttributes = new Map();
    const focusable = {
      getBoundingClientRect: () => ({ top: focusTop }),
      getAttribute: name => focusAttributes.get(name) ?? null,
      setAttribute: (name, value) => focusAttributes.set(name, value),
      removeAttribute: name => focusAttributes.delete(name)
    };
    const content = {
      html: "",
      querySelectorAll: () => focusTop === null ? [] : [focusable],
      getBoundingClientRect: () => {
        const expanded = classes.contains("is-expanded")
          || classes.contains("is-help-expanded")
          || classes.contains("is-measuring-natural");
        const popupHeight = content.popupOpen && !classes.contains("is-measuring-passage") ? 40 : 0;
        const height = (expanded ? content.fullHeight : content.previewHeight) + popupHeight;
        return { top: 0, bottom: height, height };
      },
      previewHeight,
      fullHeight
    };
    state.passage.querySelector = selector => {
      if (selector === ".expandable-passage__content") return content;
      if (selector === ".expandable-passage__toggle") return state.toggle;
      if (selector === ".footer-help-inline:not([hidden])" && state.passage.helpInline && !state.passage.helpInline.hidden) return state.passage.helpInline;
      return null;
    };
    state.passage.querySelectorAll = selector => selector === ".footer-help-inline:not([hidden])" && state.passage.helpInline && !state.passage.helpInline.hidden
      ? [state.passage.helpInline]
      : [];
    state.passage.dataset = {};
    state.passage.closest = () => state.passage;
    state.toggle.closest = () => state.passage;
    state.passage.content = content;
    state.passage.focusable = focusable;
    state.content = content;
    state.focusable = focusable;
    return state;
  };

  const short = makeMeasuredPassage(30, 30);
  short.content.html = `<span class="daily-verse-inline-reference"><span>Псалом 145:5</span><a href="https://example.com/bible">📖</a><span> — </span></span>${q70TextWithHelp}`;
  const long = makeMeasuredPassage(30, 60, 45);
  const passages = [short.passage, long.passage];
  const rootListeners = new Map();
  const root = {
    dataset: {},
    querySelectorAll: () => passages,
    addEventListener: (name, callback) => rootListeners.set(name, callback),
    contains: target => target === short.toggle || target === long.toggle
  };

  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { activeElement: null, documentElement: { lang: "en" }, fonts: { ready: Promise.resolve(), addEventListener() {} } }
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { addEventListener: (name, callback) => resizeListeners.set(name, callback) }
  });
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    value: class { observe() {} disconnect() {} }
  });
  Object.defineProperty(globalThis, "requestAnimationFrame", {
    configurable: true,
    value: callback => callback()
  });

  try {
    initExpandablePassages(root, "en");
    assert.equal(short.toggle.hidden, true);
    assert.equal(long.toggle.hidden, false);
    assert.equal(long.focusable.getAttribute("tabindex"), "-1");

    const makeHelpControl = entry => {
      let hidden = true;
      const inline = {
        get hidden() { return hidden; },
        set hidden(value) {
          hidden = value;
          entry.content.popupOpen = !value;
        },
        hasAttribute: name => name === "hidden" && hidden,
        contains: element => element === inline.focusTarget,
        setAttribute(name, value) { if (name === "hidden") this.hidden = true; },
        previousElementSibling: null,
        focusTarget: {}
      };
      const buttonAttributes = new Map([["aria-expanded", "false"]]);
      const button = {
        nextElementSibling: inline,
        closest: () => entry.passage,
        setAttribute(name, value) { buttonAttributes.set(name, value); },
        getAttribute(name) { return buttonAttributes.get(name) ?? null; }
      };
      inline.previousElementSibling = button;
      entry.passage.helpInline = inline;
      return { inline, button, buttonAttributes };
    };
    const shortHelp = makeHelpControl(short);
    shortHelp.inline.hidden = false;
    rootListeners.get("click")({ target: { closest: selector => selector === ".footer-help-btn" ? shortHelp.button : null } });
    resizeListeners.get("resize")();
    assert.equal(short.toggle.hidden, true, "an open popup must not make a short passage overflow");
    assert.equal(short.passage.classList.contains("is-help-expanded"), true);

    const longHelp = makeHelpControl(long);
    longHelp.inline.hidden = false;
    rootListeners.get("click")({ target: { closest: selector => selector === ".footer-help-btn" ? longHelp.button : null } });
    assert.equal(long.passage.classList.contains("is-help-expanded"), true);
    assert.equal(long.passage.classList.contains("is-expanded"), false);
    assert.equal(long.attributes.get("aria-expanded"), "true");
    resizeListeners.get("resize")();
    assert.equal(long.toggle.hidden, false, "an open popup must not change long passage overflow eligibility");

    globalThis.document.activeElement = longHelp.inline.focusTarget;
    rootListeners.get("click")({ target: { closest: selector => selector === ".expandable-passage__toggle" ? long.toggle : null } });
    assert.equal(longHelp.inline.hidden, true, "collapsing must close a popup in the same passage");
    assert.equal(longHelp.buttonAttributes.get("aria-expanded"), "false");
    assert.equal(long.passage.classList.contains("is-help-expanded"), false);
    assert.equal(long.passage.classList.contains("is-expanded"), false);
    assert.equal(long.attributes.get("aria-expanded"), "false");
    assert.equal(long.toggle.hidden, false);
    assert.equal(globalThis.document.activeElement, long.toggle, "focus should remain on the collapse control after it closes a focused popup");
    assert.equal(shortHelp.inline.hidden, false, "collapsing one passage must not close another passage's popup");

    shortHelp.inline.hidden = true;
    rootListeners.get("click")({ target: { closest: () => null } });
    assert.equal(short.passage.classList.contains("is-help-expanded"), false);

    rootListeners.get("click")({ target: { closest: () => long.toggle } });
    assert.equal(long.passage.classList.contains("is-expanded"), true);
    assert.equal(long.attributes.get("aria-expanded"), "true");
    assert.equal(long.focusable.getAttribute("tabindex"), null);

    longHelp.inline.hidden = false;
    rootListeners.get("click")({ target: { closest: selector => selector === ".footer-help-btn" ? longHelp.button : null } });
    longHelp.inline.hidden = true;
    rootListeners.get("click")({ target: { closest: () => null } });
    assert.equal(long.passage.classList.contains("is-expanded"), true, "closing a popup must preserve the user's expanded state");

    long.passage.content.fullHeight = 30;
    resizeListeners.get("resize")();
    assert.equal(long.toggle.hidden, true);
    assert.equal(long.attributes.get("aria-expanded"), "true", "a viewport change should retain the user's expansion state");
  } finally {
    for (const [key, value] of Object.entries(oldGlobals)) {
      if (value === undefined) delete globalThis[key];
      else Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
  }
});
