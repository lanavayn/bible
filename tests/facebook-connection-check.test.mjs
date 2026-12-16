import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { handler } = require("../netlify/functions/facebook-connection-check.js");

const ENV_KEYS = ["NOTIFICATION_TEST_TOKEN", "FACEBOOK_PAGE_ACCESS_TOKEN", "FACEBOOK_PAGE_ID"];
const ORIGINAL_ENV = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
const ORIGINAL_FETCH = globalThis.fetch;
const TEST_SECRET = "test-only-secret-never-return-this";
const PAGE_TOKEN = "page-token-never-return-this";

function configureEnv(overrides = {}) {
  process.env.NOTIFICATION_TEST_TOKEN = overrides.NOTIFICATION_TEST_TOKEN ?? TEST_SECRET;
  process.env.FACEBOOK_PAGE_ACCESS_TOKEN = overrides.FACEBOOK_PAGE_ACCESS_TOKEN ?? PAGE_TOKEN;
  process.env.FACEBOOK_PAGE_ID = overrides.FACEBOOK_PAGE_ID ?? "1444739262063340";
}

function makeEvent({ method = "GET", authorization = `Bearer ${TEST_SECRET}` } = {}) {
  return { httpMethod: method, headers: { authorization } };
}

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function parseResponse(result) {
  return JSON.parse(result.body);
}

test.afterEach(() => {
  for (const key of ENV_KEYS) {
    if (ORIGINAL_ENV[key] === undefined) delete process.env[key];
    else process.env[key] = ORIGINAL_ENV[key];
  }
  globalThis.fetch = ORIGINAL_FETCH;
});

test("connection check authenticates privately and verifies the configured Page and publishing permissions", async () => {
  configureEnv();
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), ...options });
    if (String(url).endsWith("/me?fields=id%2Cname")) {
      return response(200, { id: "1444739262063340", name: "Bible for All.ca" });
    }
    if (String(url).endsWith("/1444739262063340?fields=id%2Cname")) {
      return response(200, { id: "1444739262063340", name: "Bible for All.ca" });
    }
    if (String(url).endsWith("/me/permissions")) {
      return response(200, { data: [
        { permission: "pages_manage_posts", status: "granted" },
        { permission: "pages_read_engagement", status: "granted" },
        { permission: "pages_show_list", status: "granted" },
        { permission: "unrelated_permission", status: "granted" }
      ] });
    }
    throw new Error("Unexpected Graph API request.");
  };

  const result = await handler(makeEvent());
  const body = parseResponse(result);

  assert.equal(result.statusCode, 200);
  assert.equal(result.headers["Cache-Control"], "no-store");
  assert.equal(body.ok, true);
  assert.equal(body.tokenValid, true);
  assert.equal(body.configuredPageId, "1444739262063340");
  assert.equal(body.pageNameMatches, true);
  assert.equal(body.page.name, "Bible for All.ca");
  assert.equal(body.permissions.status, "verified");
  assert.equal(body.permissions.allRequiredGranted, true);
  assert.equal(body.publishingReady, true);
  assert.deepEqual(body.permissions.requiredForPublishing, {
    pages_manage_posts: "granted",
    pages_read_engagement: "granted",
    pages_show_list: "granted"
  });
  assert.equal(requests.length, 3);
  for (const request of requests) {
    assert.equal(request.method, "GET");
    assert.equal(request.headers.Authorization, `Bearer ${PAGE_TOKEN}`);
    assert.equal(new URL(request.url).searchParams.has("access_token"), false);
    assert.equal(request.url.includes(PAGE_TOKEN), false);
  }
  assert.equal(JSON.stringify(body).includes(PAGE_TOKEN), false);
  assert.equal(JSON.stringify(body).includes(TEST_SECRET), false);
});

test("connection check rejects missing or incorrect authorization before calling Facebook", async () => {
  configureEnv();
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error("Should not call Graph API."); };

  const missing = await handler(makeEvent({ authorization: "" }));
  const incorrect = await handler(makeEvent({ authorization: "Bearer wrong-secret" }));

  assert.equal(missing.statusCode, 401);
  assert.equal(incorrect.statusCode, 401);
  assert.equal(calls, 0);
  assert.equal(JSON.stringify(parseResponse(incorrect)).includes(TEST_SECRET), false);
});

test("connection check only accepts GET requests", async () => {
  configureEnv();
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; };

  const result = await handler(makeEvent({ method: "POST" }));

  assert.equal(result.statusCode, 405);
  assert.equal(result.headers.Allow, "GET");
  assert.equal(calls, 0);
});

test("connection check reports a mismatched Page identity without exposing provider error details", async () => {
  configureEnv();
  globalThis.fetch = async url => {
    if (String(url).includes("/me?")) return response(200, { id: "999", name: "Someone Else" });
    if (String(url).includes("/1444739262063340?")) return response(200, { id: "1444739262063340", name: "Bible for All.ca" });
    return response(400, { error: { message: PAGE_TOKEN, code: 100 } });
  };

  const result = await handler(makeEvent());
  const body = parseResponse(result);

  assert.equal(result.statusCode, 409);
  assert.equal(body.ok, false);
  assert.equal(body.tokenIdentity.id, "999");
  assert.equal(body.pageIdMatches, false);
  assert.equal(body.pageNameMatches, false);
  assert.equal(body.permissions.status, "unavailable");
  assert.equal(JSON.stringify(body).includes(PAGE_TOKEN), false);
});

test("connection check marks publishing permissions unknown when Meta does not expose them", async () => {
  configureEnv();
  globalThis.fetch = async url => {
    if (String(url).includes("/me?")) return response(200, { id: "1444739262063340", name: "Bible for All.ca" });
    if (String(url).includes("/1444739262063340?")) return response(200, { id: "1444739262063340", name: "Bible for All.ca" });
    return response(400, { error: { message: "Unsupported request", code: 100 } });
  };

  const result = await handler(makeEvent());
  const body = parseResponse(result);

  assert.equal(result.statusCode, 200);
  assert.equal(body.ok, true);
  assert.equal(body.permissions.status, "unavailable");
  assert.equal(body.permissions.allRequiredGranted, null);
  assert.equal(body.publishingReady, null);
  assert.match(body.permissions.verificationHint, /\/debug_token/);
  assert.match(body.permissions.verificationHint, /expected Page ID/);
  assert.deepEqual(body.permissions.requiredForPublishing, {
    pages_manage_posts: "unknown",
    pages_read_engagement: "unknown",
    pages_show_list: "unknown"
  });
  assert.equal(JSON.stringify(body).includes("Unsupported request"), false);
});

test("connection check handles invalid Facebook tokens without returning Graph API secrets or messages", async () => {
  configureEnv();
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  globalThis.fetch = async () => response(400, {
    error: { message: `Invalid token ${PAGE_TOKEN}`, code: 190 }
  });

  try {
    const result = await handler(makeEvent());
    const body = parseResponse(result);

    assert.equal(result.statusCode, 502);
    assert.equal(body.tokenValid, false);
    assert.equal(body.phase, "token_identity");
    assert.equal(body.providerStatus, 400);
    assert.equal(body.providerErrorCode, 190);
    assert.equal(JSON.stringify(body).includes(PAGE_TOKEN), false);
    assert.equal(JSON.stringify(body).includes(TEST_SECRET), false);
    assert.match(JSON.stringify(logged), /providerStatus.*400/);
    assert.match(JSON.stringify(logged), /providerErrorCode.*190/);
    assert.equal(JSON.stringify(logged).includes(PAGE_TOKEN), false);
    assert.equal(JSON.stringify(logged).includes("Invalid token"), false);
  } finally {
    console.error = originalError;
  }
});

test("connection check returns only sanitized phase diagnostics for network failures", async () => {
  configureEnv();
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  globalThis.fetch = async () => { throw new Error(`network failed ${PAGE_TOKEN}`); };

  try {
    const result = await handler(makeEvent());
    const body = parseResponse(result);

    assert.equal(result.statusCode, 502);
    assert.equal(body.phase, "token_identity");
    assert.equal(body.failure, "network_error");
    assert.equal(JSON.stringify(body).includes(PAGE_TOKEN), false);
    assert.equal(JSON.stringify(logged).includes(PAGE_TOKEN), false);
    assert.equal(JSON.stringify(logged).includes("network failed"), false);
  } finally {
    console.error = originalError;
  }
});

test("connection check handles missing configuration without making external requests", async () => {
  configureEnv({ FACEBOOK_PAGE_ACCESS_TOKEN: "", FACEBOOK_PAGE_ID: "invalid" });
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; };

  const result = await handler(makeEvent());
  const body = parseResponse(result);

  assert.equal(result.statusCode, 503);
  assert.equal(body.tokenValid, null);
  assert.equal(body.permissions.status, "unavailable");
  assert.equal(calls, 0);
});

test("connection check refuses a configured Page ID other than the approved Page ID", async () => {
  configureEnv({ FACEBOOK_PAGE_ID: "123456789012345" });
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; };

  const result = await handler(makeEvent());
  const body = parseResponse(result);

  assert.equal(result.statusCode, 409);
  assert.equal(body.configuredPageIdMatchesExpected, false);
  assert.equal(body.pageMatches, false);
  assert.equal(calls, 0);
});
