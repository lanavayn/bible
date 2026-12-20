import notificationCore from "./_daily-verse-notification-core.js";
import { buildDailyVerseJson, buildFacebookVerseIntro } from "./daily-verse-json.mjs";
import { getStore } from "@netlify/blobs";

const GRAPH_API_BASE = "https://graph.facebook.com/v27.0";
const ENGLISH_PAGE_ID = "1444739262063340";
const EXPECTED_RUSSIAN_PAGE_ID = "1562435473613399";
const FACEBOOK_IMAGE_PATH = "/images/facebook/daily-verse-banner-ru-1200x240.jpg";
const PRODUCTION_SITE_NAME = "lana-bible-2025";
const PRODUCTION_SITE_URL = "https://bibleforall.ca";
const TORONTO_TIME_ZONE = "America/Toronto";
const REQUEST_TIMEOUT_MS = 10000;
const START_MINUTE_GRACE = 10;
const MAX_FACEBOOK_REFLECTION_LENGTH = 140;
const inFlightTorontoDates = new Set();

export const config = {
  // 14:00 UTC maps to 10:00 Toronto in daylight time. 15:00 UTC maps to
  // 10:00 Toronto in standard time. The handler validates the local window.
  schedule: "0 14,15 * * *"
};

const { getCurrentDailyVerse } = notificationCore;

export default async function handler() {
  return runRussianFacebookVerseOfDay();
}

async function runRussianFacebookVerseOfDay({
  now = new Date(),
  env = process.env,
  fetchImpl = globalThis.fetch,
  claimPublicationDate = claimTorontoPublicationDate,
  inFlightDates = inFlightTorontoDates
} = {}) {
  const torontoTime = getTorontoDateTime(now);
  const siteUrl = getProductionSiteUrl(env.SITE_NAME, env.URL);
  if (!siteUrl) return result("skipped", "wrong-site", torontoTime.date);
  if (env.FACEBOOK_RU_AUTOPUBLISH_ENABLED !== "true") {
    return result("skipped", "disabled", torontoTime.date);
  }
  if (torontoTime.hour !== 10 || torontoTime.minute >= START_MINUTE_GRACE) {
    return result("skipped", "outside-toronto-10am-window", torontoTime.date);
  }

  const pageToken = env.FACEBOOK_RU_PAGE_ACCESS_TOKEN;
  const configuredPageId = String(env.FACEBOOK_RU_PAGE_ID || "").trim();
  if (!pageToken || configuredPageId !== EXPECTED_RUSSIAN_PAGE_ID || configuredPageId === ENGLISH_PAGE_ID) {
    console.error("[Facebook RU Verse of the Day] Russian Page settings are incomplete or invalid.");
    return result("failed", "invalid-russian-page-configuration", torontoTime.date);
  }

  let phase = "page_identity";
  try {
    const identity = await verifyRussianPageIdentity({ pageId: configuredPageId, pageToken, fetchImpl });
    if (!identity.matches) {
      console.error("[Facebook RU Verse of the Day] Page Token identity did not match the configured Russian Page.", {
        phase,
        providerStatus: identity.providerStatus,
        providerErrorCode: identity.providerErrorCode
      });
      return result("failed", "russian-page-identity-unverified", torontoTime.date);
    }
  } catch (error) {
    console.error("[Facebook RU Verse of the Day] Page Token identity check failed.", {
      phase,
      failure: error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "request-failed"
    });
    return result("failed", "russian-page-identity-check-failed", torontoTime.date);
  }

  const selection = getCurrentDailyVerse(now);
  const verse = buildDailyVerseJson(selection, "ru", siteUrl);
  const caption = buildRussianFacebookPostText(verse, selection.verse?.interpretation_ru);
  if (!caption) return result("skipped", "russian-verse-unavailable", torontoTime.date);
  if (inFlightDates.has(torontoTime.date)) {
    return result("skipped", "publication-already-running", torontoTime.date);
  }
  inFlightDates.add(torontoTime.date);

  phase = "publication_claim";
  try {
    const claimed = await claimPublicationDate({
      language: "ru",
      pageId: configuredPageId,
      torontoDate: torontoTime.date
    });
    if (!claimed) return result("skipped", "publication-already-claimed", torontoTime.date);

    phase = "duplicate_check";
    const existingPost = await findExistingPost({
      pageId: configuredPageId,
      pageToken,
      expectedMessage: caption,
      expectedTorontoDate: torontoTime.date,
      fetchImpl
    });
    if (existingPost) {
      return { ...result("skipped", "duplicate", torontoTime.date), postId: existingPost.id };
    }

    phase = "publish";
    const response = await fetchImpl(`${GRAPH_API_BASE}/${configuredPageId}/photos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${pageToken}`,
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        url: new URL(FACEBOOK_IMAGE_PATH, siteUrl).toString(),
        caption,
        published: "true"
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: "error"
    });
    const body = await response.json().catch(() => ({}));
    const publishedPostId = typeof body.post_id === "string" ? body.post_id : body.id;
    if (!response.ok || typeof publishedPostId !== "string") {
      console.error("[Facebook RU Verse of the Day] Facebook rejected the post.", {
        phase,
        providerStatus: response.status,
        providerErrorCode: getGraphErrorCode(body)
      });
      return result("failed", "facebook-post-rejected", torontoTime.date);
    }

    return { ...result("published", null, torontoTime.date), postId: publishedPostId };
  } catch (error) {
    console.error("[Facebook RU Verse of the Day] Graph API request failed.", {
      phase,
      failure: error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "request-failed",
      providerStatus: Number.isInteger(error?.providerStatus) ? error.providerStatus : null,
      providerErrorCode: Number.isInteger(error?.providerErrorCode) ? error.providerErrorCode : null
    });
    const reason = phase === "duplicate_check"
      ? "duplicate-check-failed"
      : phase === "publication_claim" ? "publication-claim-failed" : "facebook-request-failed";
    return result("failed", reason, torontoTime.date);
  } finally {
    inFlightDates.delete(torontoTime.date);
  }
}

function buildRussianFacebookPostText(verse, reflectionValue = "") {
  if (!verse?.text?.trim() || !verse?.reference?.trim() || !verse?.verseUrl?.startsWith(`${PRODUCTION_SITE_URL}/ru/?day=`)) {
    return "";
  }
  const text = verse.text.trim();
  const reference = verse.reference.trim();
  const reflectionText = typeof reflectionValue === "string" ? reflectionValue.trim() : "";
  const reflection = reflectionText.length <= MAX_FACEBOOK_REFLECTION_LENGTH ? reflectionText : "";
  return [`${buildFacebookVerseIntro(text, reference)}\n${verse.verseUrl}`, text, reflection]
    .filter(Boolean)
    .join("\n\n");
}

async function claimTorontoPublicationDate({ language, pageId, torontoDate }) {
  const store = getStore("facebook-verse-of-day-ru", { consistency: "strong" });
  const key = `publication-claim-${language}-${pageId}-${torontoDate}`;
  const { modified } = await store.setJSON(key, {
    language,
    pageId,
    claimedAt: new Date().toISOString()
  }, { onlyIfNew: true });
  return modified === true;
}

async function findExistingPost({ pageId, pageToken, expectedMessage, expectedTorontoDate, fetchImpl = globalThis.fetch }) {
  const url = new URL(`${GRAPH_API_BASE}/${pageId}/posts`);
  url.searchParams.set("fields", "id,message,created_time,permalink_url");
  url.searchParams.set("limit", "100");
  const response = await fetchImpl(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${pageToken}`, Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "error"
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !Array.isArray(body.data)) {
    const error = new Error("Could not check recent Russian Page posts.");
    error.providerStatus = response.status;
    error.providerErrorCode = getGraphErrorCode(body);
    throw error;
  }
  return body.data.find(post => post?.message === expectedMessage
    && typeof post?.id === "string"
    && Number.isFinite(Date.parse(post?.created_time))
    && getTorontoDateTime(new Date(post.created_time)).date === expectedTorontoDate) || null;
}

async function verifyRussianPageIdentity({ pageId, pageToken, fetchImpl }) {
  const tokenIdentity = await graphGet("/me", { fields: "id,name" }, pageToken, fetchImpl);
  if (!tokenIdentity.ok || !tokenIdentity.body?.id) {
    return {
      matches: false,
      providerStatus: tokenIdentity.status,
      providerErrorCode: getGraphErrorCode(tokenIdentity.body)
    };
  }
  const page = await graphGet(`/${encodeURIComponent(pageId)}`, { fields: "id,name" }, pageToken, fetchImpl);
  if (!page.ok || !page.body?.id) {
    return { matches: false, providerStatus: page.status, providerErrorCode: getGraphErrorCode(page.body) };
  }
  const expectedPageName = "Библия для всех - Bible for All.ca";
  const matches = String(tokenIdentity.body.id) === pageId
    && String(page.body.id) === pageId
    && normalizePageName(tokenIdentity.body.name) === normalizePageName(expectedPageName)
    && normalizePageName(page.body.name) === normalizePageName(expectedPageName);
  return { matches, providerStatus: matches ? 200 : 409, providerErrorCode: null };
}

async function graphGet(path, query, pageToken, fetchImpl) {
  const url = new URL(`${GRAPH_API_BASE}${path}`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  const response = await fetchImpl(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${pageToken}`, Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "error"
  });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

function normalizePageName(value) {
  return typeof value === "string" ? value.trim().toLocaleLowerCase("ru-RU") : "";
}

function getTorontoDateTime(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TORONTO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    hour: Number(values.hour),
    minute: Number(values.minute)
  };
}

function getProductionSiteUrl(siteName, siteUrl) {
  if (siteName !== PRODUCTION_SITE_NAME) return null;
  try {
    const candidate = new URL(siteUrl);
    if (candidate.protocol !== "https:" || candidate.hostname.toLowerCase() !== "bibleforall.ca") {
      return null;
    }
    return PRODUCTION_SITE_URL;
  } catch {
    return null;
  }
}

function getGraphErrorCode(body) {
  const code = body?.error?.code;
  return Number.isInteger(code) ? code : null;
}

function result(status, reason, date) {
  return { status, reason, torontoDate: date, timeZone: TORONTO_TIME_ZONE };
}

export {
  FACEBOOK_IMAGE_PATH,
  EXPECTED_RUSSIAN_PAGE_ID,
  buildRussianFacebookPostText,
  findExistingPost,
  getTorontoDateTime,
  getProductionSiteUrl,
  verifyRussianPageIdentity,
  runRussianFacebookVerseOfDay
};
