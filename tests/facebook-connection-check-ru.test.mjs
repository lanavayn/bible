import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { handler } = require("../netlify/functions/facebook-connection-check-ru.js");
const TEST_TOKEN = "local-connection-test-token";
const RU_PAGE_ID = "1562435473613399";
const RU_PAGE_NAME = "Библия для всех - Bible for All.ca";

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

async function withEnvironment(values, callback) {
  const names = ["NOTIFICATION_TEST_TOKEN", "FACEBOOK_RU_PAGE_ACCESS_TOKEN", "FACEBOOK_RU_PAGE_ID"];
  const old = Object.fromEntries(names.map(name => [name, process.env[name]]));
  for (const name of names) {
    if (values[name] === undefined) delete process.env[name];
    else process.env[name] = values[name];
  }
  try { return await callback(); }
  finally {
    for (const name of names) {
      if (old[name] === undefined) delete process.env[name];
      else process.env[name] = old[name];
    }
  }
}

async function withFetch(fetchImpl, callback) {
  const previous = global.fetch;
  global.fetch = fetchImpl;
  try { return await callback(); }
  finally { global.fetch = previous; }
}

function authorizedEvent() {
  return { httpMethod: "GET", headers: { authorization: `Bearer ${TEST_TOKEN}` } };
}

test("Russian connection check rejects missing configuration and unauthorized calls before Graph API", async () => {
  await withEnvironment({}, async () => {
    await withFetch(async () => { throw new Error("Graph should not be called"); }, async () => {
      assert.equal((await handler(authorizedEvent())).statusCode, 503);
      process.env.NOTIFICATION_TEST_TOKEN = TEST_TOKEN;
      assert.equal((await handler({ ...authorizedEvent(), headers: { authorization: "Bearer wrong" } })).statusCode, 401);
    });
  });
});

test("Russian connection check refuses English Page ID without calling Graph API", async () => {
  await withEnvironment({
    NOTIFICATION_TEST_TOKEN: TEST_TOKEN,
    FACEBOOK_RU_PAGE_ACCESS_TOKEN: "page-token-test",
    FACEBOOK_RU_PAGE_ID: "1444739262063340"
  }, async () => withFetch(async () => { throw new Error("Graph should not be called"); }, async () => {
    const result = await handler(authorizedEvent());
    assert.equal(result.statusCode, 409);
    assert.equal(JSON.parse(result.body).pageMatches, false);
  }));
});

test("Russian connection check refuses the superseded Russian Page ID without calling Graph API", async () => {
  await withEnvironment({
    NOTIFICATION_TEST_TOKEN: TEST_TOKEN,
    FACEBOOK_RU_PAGE_ACCESS_TOKEN: "page-token-test",
    FACEBOOK_RU_PAGE_ID: "61597619856565"
  }, async () => withFetch(async () => { throw new Error("Graph should not be called"); }, async () => {
    const result = await handler(authorizedEvent());
    assert.equal(result.statusCode, 409);
    const body = JSON.parse(result.body);
    assert.equal(body.configuredPageIdMatchesExpected, false);
    assert.equal(body.pageMatches, false);
  }));
});

test("Russian connection check verifies identity and read access without publishing", async () => {
  const requests = [];
  await withEnvironment({
    NOTIFICATION_TEST_TOKEN: TEST_TOKEN,
    FACEBOOK_RU_PAGE_ACCESS_TOKEN: "page-token-test",
    FACEBOOK_RU_PAGE_ID: RU_PAGE_ID
  }, async () => withFetch(async (input, options) => {
    const url = new URL(input);
    requests.push({ url, method: options.method });
    if (url.pathname.endsWith("/me") && url.searchParams.get("fields") === "id,name") {
      return response(200, { id: RU_PAGE_ID, name: RU_PAGE_NAME });
    }
    if (url.pathname.endsWith(`/${RU_PAGE_ID}`)) return response(200, { id: RU_PAGE_ID, name: RU_PAGE_NAME });
    if (url.pathname.endsWith(`/${RU_PAGE_ID}/posts`)) return response(200, { data: [] });
    if (url.pathname.endsWith("/me/permissions")) return response(400, { error: { code: 200 } });
    throw new Error("Unexpected Graph endpoint");
  }, async () => {
    const result = await handler(authorizedEvent());
    const body = JSON.parse(result.body);
    assert.equal(result.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.pageMatches, true);
    assert.equal(body.postsRead.status, "available");
    assert.equal(body.permissions.status, "unknown");
    assert.equal(body.permissions.allRequiredGranted, null);
    assert.equal(body.publishingReady, null);
    assert.ok(requests.every(request => request.method === "GET"));
    assert.equal(requests.some(request => request.url.pathname.endsWith("/photos")), false);
  }));
});

test("Russian connection check detects a token attached to a differently named Page", async () => {
  await withEnvironment({
    NOTIFICATION_TEST_TOKEN: TEST_TOKEN,
    FACEBOOK_RU_PAGE_ACCESS_TOKEN: "page-token-test",
    FACEBOOK_RU_PAGE_ID: RU_PAGE_ID
  }, async () => withFetch(async input => {
    const url = new URL(input);
    if (url.pathname.endsWith("/me")) return response(200, { id: RU_PAGE_ID, name: "Bible for All.ca" });
    if (url.pathname.endsWith(`/${RU_PAGE_ID}/posts`)) return response(200, { data: [] });
    if (url.pathname.endsWith("/me/permissions")) return response(400, { error: { code: 200 } });
    return response(200, { id: RU_PAGE_ID, name: "Bible for All.ca" });
  }, async () => {
    const result = await handler(authorizedEvent());
    const body = JSON.parse(result.body);
    assert.equal(result.statusCode, 409);
    assert.equal(body.pageIdMatches, true);
    assert.equal(body.pageNameMatches, false);
    assert.equal(body.pageMatches, false);
  }));
});
