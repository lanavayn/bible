import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import notificationCore from "../netlify/functions/_daily-verse-notification-core.js";
import { buildDailyVerseJson } from "../netlify/functions/daily-verse-json.mjs";
import handler, {
  FACEBOOK_IMAGE_PATH,
  config,
  getTargetSiteUrl,
  getTorontoDateTime,
  isExpectedUatSite,
  isUatSiteUrl,
  runFacebookVerseOfDay
} from "../netlify/functions/facebook-verse-of-day.mjs";

const PAGE_ID = "1444739262063340";
const PAGE_TOKEN = "test-page-token-must-not-be-logged";
const SITE_URL = "https://bible-uat.netlify.app";
const PRODUCTION_SITE_NAME = "lana-bible-2025";
const PRODUCTION_SITE_URL = "https://bibleforall.ca";
const PUBLISH_TIME = new Date("2026-09-06T14:00:00.000Z");

function makeEnv(overrides = {}) {
  return {
    SITE_NAME: "bible-uat",
    URL: SITE_URL,
    FACEBOOK_AUTOPUBLISH_ENABLED: "true",
    FACEBOOK_PAGE_ID: PAGE_ID,
    FACEBOOK_PAGE_ACCESS_TOKEN: PAGE_TOKEN,
    ...overrides
  };
}

function makeProductionEnv(overrides = {}) {
  return makeEnv({ SITE_NAME: PRODUCTION_SITE_NAME, URL: PRODUCTION_SITE_URL, ...overrides });
}

function mockResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

function readJpegDimensions(buffer) {
  const startOfFrameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (buffer[offset] === 0xff) offset += 1;
    const marker = buffer[offset++];
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const segmentLength = buffer.readUInt16BE(offset);
    if (startOfFrameMarkers.has(marker)) {
      return {
        height: buffer.readUInt16BE(offset + 3),
        width: buffer.readUInt16BE(offset + 5)
      };
    }
    offset += segmentLength;
  }
  return null;
}

function getExpectedMessage(now = PUBLISH_TIME, siteUrl = SITE_URL) {
  const selection = notificationCore.getCurrentDailyVerse(now);
  return buildDailyVerseJson(selection, "en", siteUrl).facebookPostText;
}

function runWithClaim(options = {}) {
  return runFacebookVerseOfDay({ claimPublicationDate: async () => true, ...options });
}

test("Netlify cron has UTC triggers that map to 10:00 in both Toronto time offsets", () => {
  assert.equal(config.schedule, "0 14,15 * * *");
  assert.deepEqual(getTorontoDateTime(new Date("2026-03-08T14:00:00.000Z")), {
    date: "2026-03-08", hour: 10, minute: 0
  });
  assert.deepEqual(getTorontoDateTime(new Date("2026-11-01T15:00:00.000Z")), {
    date: "2026-11-01", hour: 10, minute: 0
  });
  assert.deepEqual(getTorontoDateTime(new Date("2026-03-08T15:00:00.000Z")), {
    date: "2026-03-08", hour: 11, minute: 0
  });
  assert.deepEqual(getTorontoDateTime(new Date("2026-11-01T14:00:00.000Z")), {
    date: "2026-11-01", hour: 9, minute: 0
  });
});

test("UAT URL check accepts the UAT host and rejects Production", () => {
  assert.equal(isUatSiteUrl(SITE_URL), true);
  assert.equal(isUatSiteUrl("https://uat--bibleforall.netlify.app"), false);
  assert.equal(isUatSiteUrl("https://another-uat.netlify.app"), false);
  assert.equal(isUatSiteUrl("http://localhost:8888"), false);
  assert.equal(isUatSiteUrl("https://bibleforall.ca"), false);
  assert.equal(isExpectedUatSite("bible-uat", SITE_URL), true);
  assert.equal(isExpectedUatSite("bibleforall", SITE_URL), false);
  assert.equal(isExpectedUatSite("bible-uat", "https://bibleforall.ca"), false);
  assert.equal(getTargetSiteUrl(PRODUCTION_SITE_NAME, PRODUCTION_SITE_URL), PRODUCTION_SITE_URL);
  assert.equal(getTargetSiteUrl(PRODUCTION_SITE_NAME, "https://bible-uat.netlify.app"), null);
  assert.equal(getTargetSiteUrl("bibleforall", PRODUCTION_SITE_URL), null);
});

test("Facebook daily banner is a 1200x240 repository JPEG compatible with Page Photos", async () => {
  const image = await readFile(new URL("../images/facebook/daily-verse-banner-1200x240.jpg", import.meta.url));
  const previousImage = await readFile(new URL("../images/facebook/daily-verse-banner-1200x300.jpg", import.meta.url));
  const originalImage = await readFile(new URL("../images/facebook/daily-verse-banner-1200x400.jpg", import.meta.url));
  assert.equal(FACEBOOK_IMAGE_PATH, "/images/facebook/daily-verse-banner-1200x240.jpg");
  assert.deepEqual([...image.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.deepEqual(readJpegDimensions(image), { width: 1200, height: 240 });
  assert.ok(image.length > 0 && image.length < 1024 * 1024);
  assert.ok(image.length <= 10 * 1024 * 1024);
  assert.deepEqual(readJpegDimensions(previousImage), { width: 1200, height: 300 });
  assert.deepEqual(readJpegDimensions(originalImage), { width: 1200, height: 400 });
});

test("handler leaves automatic publication disabled by default", async () => {
  const originalSiteName = process.env.SITE_NAME;
  const originalUrl = process.env.URL;
  const originalEnabled = process.env.FACEBOOK_AUTOPUBLISH_ENABLED;
  process.env.SITE_NAME = "bible-uat";
  process.env.URL = SITE_URL;
  delete process.env.FACEBOOK_AUTOPUBLISH_ENABLED;
  try {
    const response = await handler();
    assert.equal(response.status, "skipped");
    assert.equal(response.reason, "disabled");
  } finally {
    if (originalSiteName === undefined) delete process.env.SITE_NAME;
    else process.env.SITE_NAME = originalSiteName;
    if (originalUrl === undefined) delete process.env.URL;
    else process.env.URL = originalUrl;
    if (originalEnabled === undefined) delete process.env.FACEBOOK_AUTOPUBLISH_ENABLED;
    else process.env.FACEBOOK_AUTOPUBLISH_ENABLED = originalEnabled;
  }
});

test("scheduled publisher skips a wrong site, disabled setting, and wrong time without API calls", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; throw new Error("unexpected API call"); };
  const now = PUBLISH_TIME;

  const wrongSite = await runFacebookVerseOfDay({ now, env: makeEnv({ SITE_NAME: "bibleforall" }), fetchImpl });
  const disabled = await runFacebookVerseOfDay({ now, env: makeEnv({ FACEBOOK_AUTOPUBLISH_ENABLED: "false" }), fetchImpl });
  const outsideWindow = await runFacebookVerseOfDay({
    now: new Date("2026-09-06T14:10:00.000Z"), env: makeEnv(), fetchImpl
  });

  assert.equal(wrongSite.reason, "wrong-site");
  assert.equal(disabled.reason, "disabled");
  assert.equal(outsideWindow.reason, "outside-toronto-10am-window");
  assert.equal(calls, 0);
});

test("missing autopublish flag on the exact UAT target fails closed before any Facebook API call", async () => {
  let calls = 0;
  const response = await runFacebookVerseOfDay({
    now: PUBLISH_TIME,
    env: makeEnv({ FACEBOOK_AUTOPUBLISH_ENABLED: undefined }),
    fetchImpl: async () => { calls += 1; throw new Error("unexpected Facebook API call"); }
  });
  assert.equal(response.status, "skipped");
  assert.equal(response.reason, "disabled");
  assert.equal(calls, 0);
});

test("missing autopublish flag on the Production target also fails closed before any Facebook API call", async () => {
  let calls = 0;
  const response = await runFacebookVerseOfDay({
    now: PUBLISH_TIME,
    env: makeProductionEnv({ FACEBOOK_AUTOPUBLISH_ENABLED: undefined }),
    fetchImpl: async () => { calls += 1; throw new Error("unexpected Facebook API call"); }
  });
  assert.equal(response.status, "skipped");
  assert.equal(response.reason, "disabled");
  assert.equal(calls, 0);
});

test("scheduled publisher checks /posts then publishes the existing caption with the daily image", async () => {
  const expectedMessage = getExpectedMessage();
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url: String(url), ...options });
    if (options.method === "GET") {
      assert.equal(new URL(url).pathname, `/v27.0/${PAGE_ID}/posts`);
      return mockResponse(200, { data: [] });
    }
    assert.equal(new URL(url).pathname, `/v27.0/${PAGE_ID}/photos`);
    assert.equal(options.headers.Authorization, `Bearer ${PAGE_TOKEN}`);
    assert.equal(new URL(url).searchParams.has("access_token"), false);
    const params = new URLSearchParams(options.body);
    assert.equal(params.get("url"), `${SITE_URL}${FACEBOOK_IMAGE_PATH}`);
    assert.equal(params.get("caption"), expectedMessage);
    assert.match(params.get("caption").split("\n")[0], /^.+ \d+:\d+(?:-\d+)? — /);
    assert.equal(params.get("published"), "true");
    return mockResponse(200, { id: `${PAGE_ID}_photo_123`, post_id: `${PAGE_ID}_post_123` });
  };

  const response = await runWithClaim({ now: PUBLISH_TIME, env: makeEnv(), fetchImpl });

  assert.equal(response.status, "published");
  assert.equal(response.torontoDate, "2026-09-06");
  assert.equal(response.postId, `${PAGE_ID}_post_123`);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].method, "GET");
  assert.equal(new URL(requests[0].url).pathname, `/v27.0/${PAGE_ID}/posts`);
  assert.equal(requests[1].method, "POST");
  assert.equal(new URL(requests[1].url).pathname, `/v27.0/${PAGE_ID}/photos`);
  assert.equal(requests.every(request => !request.url.includes(PAGE_TOKEN)), true);
});

test("production target keeps the same schedule and builds the Verse link on bibleforall.ca", async () => {
  const expectedMessage = buildDailyVerseJson(
    notificationCore.getCurrentDailyVerse(PUBLISH_TIME), "en", PRODUCTION_SITE_URL
  ).facebookPostText;
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url: String(url), ...options });
    if (options.method === "GET") return mockResponse(200, { data: [] });
    const params = new URLSearchParams(options.body);
    assert.equal(new URL(url).pathname, `/v27.0/${PAGE_ID}/photos`);
    assert.equal(params.get("url"), `${PRODUCTION_SITE_URL}${FACEBOOK_IMAGE_PATH}`);
    assert.equal(params.get("caption"), expectedMessage);
    assert.equal(params.get("published"), "true");
    return mockResponse(200, { id: "mock-production-photo", post_id: "mock-production-post" });
  };
  const response = await runWithClaim({ now: PUBLISH_TIME, env: makeProductionEnv(), fetchImpl });

  assert.equal(response.status, "published");
  assert.equal(expectedMessage.includes(PRODUCTION_SITE_URL), true);
  assert.equal(expectedMessage.includes(SITE_URL), false);
  assert.equal(requests.length, 2);
  assert.equal(new URL(requests[0].url).pathname, `/v27.0/${PAGE_ID}/posts`);
  assert.equal(new URL(requests[1].url).pathname, `/v27.0/${PAGE_ID}/photos`);
});

test("duplicate from today is skipped and an identical post from an earlier day does not block today's post", async () => {
  const expectedMessage = getExpectedMessage();
  const requests = [];
  let existingPostDate = "2026-09-06T13:15:00.000Z";
  const fetchImpl = async (url, options) => {
    requests.push(options.method);
    if (options.method === "GET") {
      return mockResponse(200, { data: [{
        id: "existing-post-id",
        message: expectedMessage,
        created_time: existingPostDate
      }] });
    }
    return mockResponse(200, { id: "new-post-id" });
  };

  const duplicate = await runWithClaim({ now: PUBLISH_TIME, env: makeEnv(), fetchImpl });
  assert.equal(duplicate.status, "skipped");
  assert.equal(duplicate.reason, "duplicate");
  assert.deepEqual(requests, ["GET"]);

  existingPostDate = "2026-09-05T13:15:00.000Z";
  const nextDatePost = await runWithClaim({
    now: new Date("2026-09-07T14:00:00.000Z"), env: makeEnv(), fetchImpl
  });
  assert.equal(nextDatePost.status, "published");
  assert.deepEqual(requests, ["GET", "GET", "POST"]);
});

test("simultaneous invocations in one function instance produce at most one post", async () => {
  let releaseFeed;
  let signalFeedStarted;
  const feedStarted = new Promise(resolve => { signalFeedStarted = resolve; });
  const pendingFeed = new Promise(resolve => { releaseFeed = resolve; });
  const methods = [];
  const fetchImpl = async (_url, options) => {
    methods.push(options.method);
    if (options.method === "GET") {
      signalFeedStarted();
      return pendingFeed;
    }
    return mockResponse(200, { id: "single-post-id" });
  };

  const firstRun = runWithClaim({ now: PUBLISH_TIME, env: makeEnv(), fetchImpl });
  await feedStarted;
  const overlappingRun = await runWithClaim({ now: PUBLISH_TIME, env: makeEnv(), fetchImpl });
  releaseFeed(mockResponse(200, { data: [] }));
  const firstResult = await firstRun;

  assert.equal(overlappingRun.status, "skipped");
  assert.equal(overlappingRun.reason, "publication-already-running");
  assert.equal(firstResult.status, "published");
  assert.deepEqual(methods, ["GET", "POST"]);
});

test("an atomic shared claim prevents separate function instances from publishing twice", async () => {
  let claimExists = false;
  const acquireAtomicClaim = async () => {
    if (claimExists) return false;
    claimExists = true;
    return true;
  };
  let releaseFeed;
  let signalFeedStarted;
  const feedStarted = new Promise(resolve => { signalFeedStarted = resolve; });
  const pendingFeed = new Promise(resolve => { releaseFeed = resolve; });
  const methods = [];
  const fetchImpl = async (_url, options) => {
    methods.push(options.method);
    if (options.method === "GET") {
      signalFeedStarted();
      return pendingFeed;
    }
    return mockResponse(200, { id: "single-cross-instance-post" });
  };
  const firstRun = runFacebookVerseOfDay({
    now: PUBLISH_TIME, env: makeEnv(), fetchImpl, claimPublicationDate: acquireAtomicClaim,
    inFlightDates: new Set()
  });
  await feedStarted;
  const secondRun = await runFacebookVerseOfDay({
    now: PUBLISH_TIME, env: makeEnv(), fetchImpl, claimPublicationDate: acquireAtomicClaim,
    inFlightDates: new Set()
  });
  releaseFeed(mockResponse(200, { data: [] }));
  const firstResult = await firstRun;

  assert.equal(secondRun.status, "skipped");
  assert.equal(secondRun.reason, "publication-already-claimed");
  assert.equal(firstResult.status, "published");
  assert.deepEqual(methods, ["GET", "POST"]);
});

test("failure to claim the shared date prevents all Facebook requests", async () => {
  let calls = 0;
  const response = await runFacebookVerseOfDay({
    now: PUBLISH_TIME,
    env: makeEnv(),
    claimPublicationDate: async () => { throw new Error("storage unavailable"); },
    fetchImpl: async () => { calls += 1; throw new Error("unexpected API request"); }
  });
  assert.equal(response.status, "failed");
  assert.equal(response.reason, "publication-claim-failed");
  assert.equal(calls, 0);
});

test("a short scheduler delay within the 10am Toronto window is accepted", async () => {
  const fetchImpl = async (_url, options) => options.method === "GET"
    ? mockResponse(200, { data: [] })
    : mockResponse(200, { id: "post-after-scheduler-delay" });
  const response = await runWithClaim({
    now: new Date("2026-09-06T14:07:00.000Z"), env: makeEnv(), fetchImpl
  });
  assert.equal(response.status, "published");
});

test("invalid UAT configuration fails closed before Facebook API calls", async () => {
  let calls = 0;
  const response = await runWithClaim({
    now: PUBLISH_TIME,
    env: makeEnv({ FACEBOOK_PAGE_ID: "wrong-page-id" }),
    fetchImpl: async () => { calls += 1; }
  });
  assert.equal(response.status, "failed");
  assert.equal(response.reason, "invalid-uat-configuration");
  assert.equal(calls, 0);
});

test("failure to check for duplicates prevents a post and logs only safe provider diagnostics", async () => {
  const originalError = console.error;
  const logs = [];
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url: String(url), method: options.method });
    return mockResponse(400, {
      error: { code: 200, message: `permission failure with ${PAGE_TOKEN}` }
    });
  };
  console.error = (...args) => logs.push(args);
  try {
    const response = await runWithClaim({ now: PUBLISH_TIME, env: makeEnv(), fetchImpl });
    assert.equal(response.status, "failed");
    assert.equal(response.reason, "duplicate-check-failed");
    assert.deepEqual(requests, [{
      url: `https://graph.facebook.com/v27.0/${PAGE_ID}/posts?fields=id%2Cmessage%2Ccreated_time%2Cpermalink_url&limit=100`,
      method: "GET"
    }]);
    assert.equal(JSON.stringify(logs).includes(PAGE_TOKEN), false);
    assert.equal(JSON.stringify(logs).includes("permission failure"), false);
  } finally {
    console.error = originalError;
  }
});

test("Facebook rejection and network failures return safe results without exposing error text", async () => {
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  try {
    const rejected = await runWithClaim({
      now: PUBLISH_TIME,
      env: makeEnv(),
      fetchImpl: async (_url, options) => options.method === "GET"
        ? mockResponse(200, { data: [] })
        : mockResponse(400, { error: { code: 200, message: `denied ${PAGE_TOKEN}` } })
    });
    assert.equal(rejected.status, "failed");
    assert.equal(rejected.reason, "facebook-post-rejected");

    const networkFailure = await runWithClaim({
      now: PUBLISH_TIME,
      env: makeEnv(),
      fetchImpl: async (_url, options) => {
        if (options.method === "GET") return mockResponse(200, { data: [] });
        throw new Error(`network error ${PAGE_TOKEN}`);
      }
    });
    assert.equal(networkFailure.status, "failed");
    assert.equal(networkFailure.reason, "facebook-request-failed");
    assert.equal(JSON.stringify(logs).includes(PAGE_TOKEN), false);
    assert.equal(JSON.stringify(logs).includes("denied"), false);
    assert.equal(JSON.stringify(logs).includes("network error"), false);
  } finally {
    console.error = originalError;
  }
});
