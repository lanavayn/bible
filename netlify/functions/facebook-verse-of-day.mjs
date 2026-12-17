import notificationCore from "./_daily-verse-notification-core.js";
import { buildDailyVerseJson } from "./daily-verse-json.mjs";
import { getStore } from "@netlify/blobs";

const GRAPH_API_BASE = "https://graph.facebook.com/v27.0";
const EXPECTED_PAGE_ID = "1444739262063340";
const EXPECTED_SITE_NAME = "bible-uat";
const EXPECTED_SITE_URL = "https://bible-uat.netlify.app";
const TORONTO_TIME_ZONE = "America/Toronto";
const REQUEST_TIMEOUT_MS = 10000;
const START_MINUTE_GRACE = 10;
const inFlightTorontoDates = new Set();

export const config = {
  // Netlify cron is UTC. In Toronto, 14:00 UTC is 10:00 during DST and
  // 15:00 UTC is 10:00 during standard time. The handler validates local time.
  schedule: "0 14,15 * * *"
};

const { getCurrentDailyVerse } = notificationCore;

export default async function handler() {
  return runFacebookVerseOfDay();
}

async function runFacebookVerseOfDay({
  now = new Date(),
  env = process.env,
  fetchImpl = globalThis.fetch,
  claimPublicationDate = claimTorontoPublicationDate,
  inFlightDates = inFlightTorontoDates
} = {}) {
  const torontoTime = getTorontoDateTime(now);

  if (!isExpectedUatSite(env.SITE_NAME, env.URL)) {
    return result("skipped", "wrong-site", torontoTime.date);
  }
  if (env.FACEBOOK_AUTOPUBLISH_ENABLED !== "true") {
    return result("skipped", "disabled", torontoTime.date);
  }
  if (torontoTime.hour !== 10 || torontoTime.minute >= START_MINUTE_GRACE) {
    return result("skipped", "outside-toronto-10am-window", torontoTime.date);
  }

  const pageToken = env.FACEBOOK_PAGE_ACCESS_TOKEN;
  const configuredPageId = String(env.FACEBOOK_PAGE_ID || "").trim();
  const siteUrl = EXPECTED_SITE_URL;
  if (!pageToken || configuredPageId !== EXPECTED_PAGE_ID) {
    console.error("[Facebook Verse of the Day] UAT configuration is incomplete or invalid.");
    return result("failed", "invalid-uat-configuration", torontoTime.date);
  }

  const selection = getCurrentDailyVerse(now);
  const post = buildDailyVerseJson(selection, "en", siteUrl);
  if (!post?.facebookPostText) {
    return result("skipped", "verse-unavailable", torontoTime.date);
  }
  if (inFlightDates.has(torontoTime.date)) {
    return result("skipped", "publication-already-running", torontoTime.date);
  }
  inFlightDates.add(torontoTime.date);

  let phase = "duplicate_check";
  try {
    // A process-local Set cannot coordinate separate Netlify function instances.
    // Netlify Blobs' onlyIfNew write is the cross-instance atomic claim.
    phase = "publication_claim";
    const claimed = await claimPublicationDate(torontoTime.date);
    if (!claimed) {
      return result("skipped", "publication-already-claimed", torontoTime.date);
    }

    phase = "duplicate_check";
    const existingPost = await findExistingPost({
      pageId: configuredPageId,
      pageToken,
      expectedMessage: post.facebookPostText,
      expectedTorontoDate: torontoTime.date,
      fetchImpl
    });
    if (existingPost) {
      return { ...result("skipped", "duplicate", torontoTime.date), postId: existingPost.id };
    }

    phase = "publish";
    const response = await fetchImpl(`${GRAPH_API_BASE}/${configuredPageId}/feed`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${pageToken}`,
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({ message: post.facebookPostText }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      redirect: "error"
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || typeof body.id !== "string") {
      console.error("[Facebook Verse of the Day] Facebook rejected the post.", {
        phase,
        providerStatus: response.status,
        providerErrorCode: getGraphErrorCode(body)
      });
      return result("failed", "facebook-post-rejected", torontoTime.date);
    }

    return { ...result("published", null, torontoTime.date), postId: body.id };
  } catch (error) {
    console.error("[Facebook Verse of the Day] Graph API request failed.", {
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

async function claimTorontoPublicationDate(torontoDate) {
  const store = getStore("facebook-verse-of-day-uat", { consistency: "strong" });
  const { modified } = await store.setJSON(`publication-claim-${torontoDate}`, {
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
    const error = new Error("Could not check recent Page posts.");
    error.providerStatus = response.status;
    error.providerErrorCode = getGraphErrorCode(body);
    throw error;
  }
  return body.data.find(post => post?.message === expectedMessage
    && typeof post?.id === "string"
    && Number.isFinite(Date.parse(post?.created_time))
    && getTorontoDateTime(new Date(post.created_time)).date === expectedTorontoDate) || null;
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

function isUatSiteUrl(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "bible-uat.netlify.app";
  } catch {
    return false;
  }
}

function isExpectedUatSite(siteName, siteUrl) {
  return siteName === EXPECTED_SITE_NAME && isUatSiteUrl(siteUrl);
}

function getGraphErrorCode(body) {
  const code = body?.error?.code;
  return Number.isInteger(code) ? code : null;
}

function result(status, reason, date) {
  return { status, reason, torontoDate: date, timeZone: TORONTO_TIME_ZONE };
}

export {
  findExistingPost,
  getTorontoDateTime,
  isUatSiteUrl,
  isExpectedUatSite,
  claimTorontoPublicationDate,
  runFacebookVerseOfDay
};
