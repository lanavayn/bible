import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("English and Russian privacy pages are public static documents with reciprocal language links", async () => {
  const en = await read("../privacy-policy.html");
  const ru = await read("../ru/privacy-policy.html");

  assert.match(en, /<html lang="en">/);
  assert.match(ru, /<html lang="ru">/);
  assert.match(en, /rel="canonical" href="https:\/\/bibleforall\.ca\/privacy-policy\.html"/);
  assert.match(ru, /rel="canonical" href="https:\/\/bibleforall\.ca\/ru\/privacy-policy\.html"/);
  assert.match(en, /href="https:\/\/bibleforall\.ca\/ru\/privacy-policy\.html"/);
  assert.match(ru, /href="https:\/\/bibleforall\.ca\/privacy-policy\.html"/);
  assert.match(en, /id="data-deletion"/);
  assert.match(ru, /id="data-deletion"/);
  assert.match(en, /href="\/comments\.html"/);
  assert.match(ru, /href="\/ru\/comments\.html"/);
  assert.doesNotMatch(en + ru, /NOTIFICATION_TEST_TOKEN|FACEBOOK_PAGE_ACCESS_TOKEN|BEGIN PRIVATE KEY/i);
  assert.doesNotMatch(en + ru, /bible-uat\.netlify\.app\/comments|bible-uat\.netlify\.app\/ru\/comments/i);
});

test("privacy pages describe only integrations and fields present in this project", async () => {
  const en = await read("../privacy-policy.html");
  const ru = await read("../ru/privacy-policy.html");

  for (const html of [en, ru]) {
    assert.match(html, /Netlify Forms/);
    assert.match(html, /Google Analytics/);
    assert.match(html, /OneSignal/);
    assert.match(html, /Bible for All - Daily Verse/);
    assert.match(html, /does not set an automatic deletion schedule|не задан автоматический график удаления/);
    assert.match(html, /id="data-deletion"/);
    assert.doesNotMatch(html, /Meta data-deletion callback|instructions URL|intended to provide public data-deletion instructions|callback-адреса Meta|предназначен для публикации инструкций по удалению данных Meta/i);
  }

  assert.match(en, /If you would like a reply, include your email address in the optional email field/);
  assert.match(ru, /Если вы хотите получить ответ, укажите адрес электронной почты в необязательном поле email/);
});

test("Comments forms accept a privacy request and an optional reply email in both languages", async () => {
  const en = await read("../comments.html");
  const ru = await read("../ru/comments.html");

  for (const html of [en, ru]) {
    assert.match(html, /<form name="comments"[^>]*data-netlify="true"/);
    const emailField = html.match(/<input[^>]*name="email"[^>]*>/)?.[0];
    assert.ok(emailField, "Comments form should accept a reply email");
    assert.match(emailField, /type="email"/);
    assert.doesNotMatch(emailField, /\brequired\b/);
    assert.match(html, /<textarea[^>]*name="message"[^>]*required/);
  }
  assert.match(en, /Email for a reply/);
  assert.match(ru, /Email для ответа/);
});

test("all generated and static site footers link to the matching language policy", async () => {
  const footer = await read("../js/footer.js");
  const header = await read("../js/header.js");
  const staticPages = [
    ["../comments.html", "/privacy-policy.html"],
    ["../ask-question.html", "/privacy-policy.html"],
    ["../ru/comments.html", "/ru/privacy-policy.html"],
    ["../ru/ask-question.html", "/ru/privacy-policy.html"]
  ];

  assert.match(footer, /privacyHref: "\/privacy-policy\.html"/);
  assert.match(footer, /privacyHref: "\/ru\/privacy-policy\.html"/);
  assert.match(header, /"privacy-policy\.html": "privacy-policy\.html"/);
  for (const [path, href] of staticPages) {
    const html = await read(path);
    assert.ok(html.includes(`href="${href}"`), `${path} should link to ${href}`);
  }
});
