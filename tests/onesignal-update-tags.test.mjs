import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { handler } = require("../netlify/functions/onesignal-update-tags.js");
const subscriptionId = "22222222-2222-4222-8222-222222222222";
const oneSignalId = "33333333-3333-4333-8333-333333333333";
const appId = "44444444-4444-4444-8444-444444444444";
const restApiKey = "rest-key-never-log-5a9e";
const pushToken = "push-token-never-log-7c81";

async function invokeWithStubs({ responses, fetchError } = {}) {
  const oldFetch = globalThis.fetch;
  const oldEnv = {
    ONESIGNAL_APP_ID: process.env.ONESIGNAL_APP_ID,
    ONESIGNAL_REST_API_KEY: process.env.ONESIGNAL_REST_API_KEY
  };
  const oldConsole = {
    info: console.info,
    warn: console.warn,
    error: console.error
  };
  const logs = [];
  let requestIndex = 0;

  process.env.ONESIGNAL_APP_ID = appId;
  process.env.ONESIGNAL_REST_API_KEY = restApiKey;
  globalThis.fetch = async () => {
    if (fetchError) throw fetchError;
    const next = responses[requestIndex++];
    return new Response(JSON.stringify(next.body), { status: next.status });
  };
  for (const level of Object.keys(oldConsole)) {
    console[level] = (...args) => logs.push([level, ...args]);
  }

  try {
    const result = await handler({
      httpMethod: "POST",
      body: JSON.stringify({
        subscription_id: subscriptionId,
        feature: "daily-verse",
        language: "en",
        enabled: true
      })
    });
    return { result, logs, requestCount: requestIndex };
  } finally {
    globalThis.fetch = oldFetch;
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    Object.assign(console, oldConsole);
  }
}

test("successful tag sync logs only safe status diagnostics", async () => {
  const { result, logs, requestCount } = await invokeWithStubs({
    responses: [
      { status: 200, body: { identity: { onesignal_id: oneSignalId }, responseMarker: "private-response-never-log" } },
      { status: 202, body: { updateMarker: "private-update-never-log" } },
      {
        status: 200,
        body: {
          subscriptions: [{
            id: subscriptionId,
            type: "Web Push",
            enabled: true,
            notification_types: 1,
            token: pushToken
          }]
        }
      }
    ]
  });
  const output = JSON.stringify({ statusCode: result.statusCode, body: JSON.parse(result.body), logs });

  assert.equal(result.statusCode, 200);
  assert.equal(requestCount, 3);
  assert.match(output, /"phase":"complete"/);
  assert.match(output, /"status":202/);
  assert.doesNotMatch(output, new RegExp(`${subscriptionId}|${oneSignalId}|${appId}|${restApiKey}|${pushToken}`));
  assert.doesNotMatch(output, /private-response-never-log|private-update-never-log|rawResponseText|rawResponse/);
});

test("provider errors retain phase, HTTP status, and safe error code without logging the body", async () => {
  const { result, logs } = await invokeWithStubs({
    responses: [{
      status: 400,
      body: { errors: [{ code: "auth-1", title: "provider-body-never-log" }] }
    }]
  });
  const output = JSON.stringify({ result, logs });

  assert.equal(result.statusCode, 502);
  assert.match(output, /token_identity/);
  assert.match(output, /400/);
  assert.match(output, /auth-1/);
  assert.doesNotMatch(output, new RegExp(`${subscriptionId}|${oneSignalId}|${appId}|${restApiKey}|${pushToken}`));
  assert.doesNotMatch(output, /provider-body-never-log|rawResponseText|rawResponse/);
});

test("network failures log a safe phase and classification, without the error message or stack", async () => {
  const privateError = new Error(`private-network-detail ${subscriptionId} ${restApiKey}`);
  const { result, logs } = await invokeWithStubs({ fetchError: privateError });
  const output = JSON.stringify({ result, logs });

  assert.equal(result.statusCode, 502);
  assert.match(output, /token_identity/);
  assert.match(output, /provider_request_failed/);
  assert.doesNotMatch(output, new RegExp(`${subscriptionId}|${restApiKey}|private-network-detail|Error:|stack`));
});
