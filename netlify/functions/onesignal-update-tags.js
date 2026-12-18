const ONESIGNAL_API_BASE = "https://api.onesignal.com";
const ALLOWED_FEATURES = new Set(["daily-verse"]);
const ALLOWED_LANGUAGES = new Set(["ru", "en"]);
const IDENTITY_RETRY_DELAYS_MS = [0, 500, 1500, 3000];

exports.handler = async event => {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." });
  }

  let phase = "configuration";

  try {
    const payload = parseJsonBody(event.body);
    const subscriptionId = normalizeUuid(payload.subscription_id);
    const feature = normalizeFeature(payload.feature);
    const language = normalizeLanguage(payload.language);
    const enabled = Boolean(payload.enabled);
    const appId = requireEnv("ONESIGNAL_APP_ID");
    const restApiKey = requireEnv("ONESIGNAL_REST_API_KEY");

    if (!subscriptionId) {
      return jsonResponse(400, { error: "A valid subscription_id is required." });
    }

    if (!feature || !language) {
      return jsonResponse(400, { error: "Invalid notification feature or language." });
    }

    console.info("[Bible for All] OneSignal tag update started.", {
      feature,
      language,
      enabled,
      identityEndpoint: "GET /apps/{app_id}/subscriptions/{subscription_id}/user/identity"
    });

    phase = "token_identity";
    const identityResult = await fetchSubscriptionIdentityWithRetry({ appId, restApiKey, subscriptionId });

    if (identityResult.status === 404) {
      return jsonResponse(404, {
        ok: false,
        error: "OneSignal subscription identity remained unresolved after bounded propagation retries.",
        phase,
        endpoint: "GET /apps/{app_id}/subscriptions/{subscription_id}/user/identity",
        identityStatus: identityResult.status,
        providerErrorCode: identityResult.providerErrorCode,
        attempts: identityResult.attempts
      });
    }

    if (!identityResult.ok) {
      return jsonResponse(502, {
        ok: false,
        error: `OneSignal identity lookup failed with ${identityResult.status}.`,
        phase,
        endpoint: "GET /apps/{app_id}/subscriptions/{subscription_id}/user/identity",
        identityStatus: identityResult.status,
        providerErrorCode: identityResult.providerErrorCode
      });
    }

    const oneSignalId = normalizeUuid(identityResult.body?.identity?.onesignal_id);

    if (!oneSignalId) {
      return jsonResponse(502, {
        ok: false,
        error: "OneSignal identity lookup did not return a valid onesignal_id.",
        phase,
        endpoint: "GET /apps/{app_id}/subscriptions/{subscription_id}/user/identity",
        identityStatus: identityResult.status,
        providerErrorCode: identityResult.providerErrorCode
      });
    }

    const tags = buildWhitelistedTags(feature, language, enabled);
    phase = "update_tags";
    const updateResult = await updateOneSignalUserTags({ appId, restApiKey, oneSignalId, subscriptionId, tags });

    if (updateResult.status !== 202) {
      return jsonResponse(502, {
        ok: false,
        error: "OneSignal tag update failed.",
        phase,
        endpoint: "PATCH /apps/{app_id}/users/by/onesignal_id/{onesignal_id}",
        identityStatus: identityResult.status,
        updateStatus: updateResult.status,
        providerErrorCode: updateResult.providerErrorCode
      });
    }

    phase = "confirm_subscription";
    const subscriptionResult = await confirmOneSignalSubscription({
      appId,
      restApiKey,
      oneSignalId,
      subscriptionId,
      requireActive: enabled
    });

    if (enabled && !subscriptionResult.active) {
      return jsonResponse(409, {
        ok: false,
        error: "OneSignal created the Subscription record, but did not confirm it as active.",
        phase,
        endpoint: "GET /apps/{app_id}/users/by/onesignal_id/{onesignal_id}",
        subscription: subscriptionResult.subscription,
        attempts: subscriptionResult.attempts
      });
    }

    console.info("[Bible for All] OneSignal tag update completed.", {
      feature,
      language,
      enabled,
      tags,
      identityStatus: identityResult.status,
      identityAttempts: identityResult.attempts,
      updateStatus: updateResult.status,
      providerErrorCode: updateResult.providerErrorCode,
      subscriptionActive: subscriptionResult.active,
      subscriptionStatus: subscriptionResult.subscription
    });

    return jsonResponse(200, {
      ok: true,
      tags,
      phase: "complete",
      identityStatus: identityResult.status,
      identityAttempts: identityResult.attempts,
      updateStatus: updateResult.status,
      providerErrorCode: updateResult.providerErrorCode,
      subscriptionActive: subscriptionResult.active,
      subscription: subscriptionResult.subscription
    });
  } catch (error) {
    console.error("[Bible for All] OneSignal tag update failed.", {
      phase,
      failure: error.statusCode ? "configuration_or_validation" : "provider_request_failed",
      statusCode: Number.isInteger(error.statusCode) ? error.statusCode : 502,
      providerStatus: Number.isInteger(error.providerStatus) ? error.providerStatus : null,
      providerErrorCode: normalizeProviderErrorCode(error.providerErrorCode)
    });

    return jsonResponse(error.statusCode || 502, {
      error: "OneSignal tag update failed.",
      phase,
      providerStatus: Number.isInteger(error.providerStatus) ? error.providerStatus : null,
      providerErrorCode: normalizeProviderErrorCode(error.providerErrorCode)
    });
  }
};

async function fetchSubscriptionIdentityWithRetry({ appId, restApiKey, subscriptionId }) {
  let result = null;

  for (let index = 0; index < IDENTITY_RETRY_DELAYS_MS.length; index += 1) {
    const delayMs = IDENTITY_RETRY_DELAYS_MS[index];

    if (delayMs > 0) {
      await delay(delayMs);
    }

    result = await fetchSubscriptionIdentity({
      appId,
      restApiKey,
      subscriptionId,
      attempt: index + 1,
      totalAttempts: IDENTITY_RETRY_DELAYS_MS.length
    });

    if (result.status !== 404) {
      return {
        ...result,
        attempts: index + 1
      };
    }
  }

  return {
    ...result,
    attempts: IDENTITY_RETRY_DELAYS_MS.length
  };
}

async function fetchSubscriptionIdentity({ appId, restApiKey, subscriptionId, attempt, totalAttempts }) {
  const url = `${ONESIGNAL_API_BASE}/apps/${encodeURIComponent(appId)}/subscriptions/${encodeURIComponent(subscriptionId)}/user/identity`;
  const response = await fetch(url, {
    method: "GET",
    headers: {
      "Authorization": `Key ${restApiKey}`
    }
  });
  const result = await parseOneSignalResponse(response);

  console.info("[Bible for All] OneSignal identity lookup response.", {
    phase: "token_identity",
    status: result.status,
    ok: result.ok,
    attempt,
    totalAttempts,
    providerErrorCode: result.providerErrorCode,
    endpoint: "GET /apps/{app_id}/subscriptions/{subscription_id}/user/identity",
  });

  return result;
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function updateOneSignalUserTags({ appId, restApiKey, oneSignalId, subscriptionId, tags }) {
  const url = `${ONESIGNAL_API_BASE}/apps/${encodeURIComponent(appId)}/users/by/onesignal_id/${encodeURIComponent(oneSignalId)}`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      "Authorization": `Key ${restApiKey}`,
      "Content-Type": "application/json; charset=utf-8",
      "onesignal-subscription-id": subscriptionId
    },
    body: JSON.stringify({
      properties: { tags }
    })
  });
  const result = await parseOneSignalResponse(response);

  console.info("[Bible for All] OneSignal user tag update response.", {
    phase: "update_tags",
    status: result.status,
    ok: result.ok,
    providerErrorCode: result.providerErrorCode,
    endpoint: "PATCH /apps/{app_id}/users/by/onesignal_id/{onesignal_id}"
  });

  return result;
}

async function confirmOneSignalSubscription({ appId, restApiKey, oneSignalId, subscriptionId, requireActive }) {
  let latest = null;

  for (let index = 0; index < IDENTITY_RETRY_DELAYS_MS.length; index += 1) {
    const delayMs = IDENTITY_RETRY_DELAYS_MS[index];
    if (delayMs > 0) await delay(delayMs);

    latest = await fetchOneSignalUser({ appId, restApiKey, oneSignalId });
    const rawSubscription = Array.isArray(latest.body?.subscriptions)
      ? latest.body.subscriptions.find(item => item?.id === subscriptionId)
      : null;
    const subscription = summarizeSubscription(rawSubscription);
    const active = isActiveSubscription(subscription);

    console.info("[Bible for All] OneSignal subscription confirmation.", {
      phase: "confirm_subscription",
      attempt: index + 1,
      totalAttempts: IDENTITY_RETRY_DELAYS_MS.length,
      endpoint: "GET /apps/{app_id}/users/by/onesignal_id/{onesignal_id}",
      httpStatus: latest.status,
      providerErrorCode: latest.providerErrorCode,
      subscription,
      active
    });

    if (!latest.ok || active || !requireActive) {
      return { active, subscription, attempts: index + 1 };
    }
  }

  const rawSubscription = Array.isArray(latest?.body?.subscriptions)
    ? latest.body.subscriptions.find(item => item?.id === subscriptionId)
    : null;
  const subscription = summarizeSubscription(rawSubscription);
  return {
    active: isActiveSubscription(subscription),
    subscription,
    attempts: IDENTITY_RETRY_DELAYS_MS.length
  };
}

async function fetchOneSignalUser({ appId, restApiKey, oneSignalId }) {
  const url = `${ONESIGNAL_API_BASE}/apps/${encodeURIComponent(appId)}/users/by/onesignal_id/${encodeURIComponent(oneSignalId)}`;
  const response = await fetch(url, {
    method: "GET",
    headers: {
      "Authorization": `Key ${restApiKey}`
    }
  });
  return parseOneSignalResponse(response);
}

function summarizeSubscription(subscription) {
  if (!subscription) return null;
  return {
    type: subscription.type || null,
    enabled: subscription.enabled === true,
    notification_types: Number.isFinite(subscription.notification_types)
      ? subscription.notification_types
      : null,
    hasToken: Boolean(subscription.token)
  };
}

function isActiveSubscription(subscription) {
  return Boolean(
    subscription
    && subscription.enabled === true
    && Number(subscription.notification_types) > 0
    && subscription.hasToken
  );
}

async function parseOneSignalResponse(response) {
  const rawText = await response.text();
  let body = null;

  try {
    body = rawText ? JSON.parse(rawText) : null;
  } catch (error) {
    body = { raw: rawText };
  }

  return {
    status: response.status,
    ok: response.ok,
    body,
    providerErrorCode: extractProviderErrorCode(body)
  };
}

function extractProviderErrorCode(body) {
  const value = body?.errors?.[0]?.code ?? body?.error?.code ?? body?.code ?? null;
  return normalizeProviderErrorCode(value);
}

function normalizeProviderErrorCode(value) {
  if (Number.isInteger(value)) return value;
  if (typeof value === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(value)) return value;
  return null;
}

function buildWhitelistedTags(feature, language, enabled) {
  return {
    daily_verse: "",
    daily_question: "",
    daily_verse_language: enabled ? language : ""
  };
}

function parseJsonBody(body) {
  try {
    return body ? JSON.parse(body) : {};
  } catch (error) {
    const parseError = new Error("Invalid JSON body.");
    parseError.statusCode = 400;
    throw parseError;
  }
}

function normalizeFeature(feature) {
  return ALLOWED_FEATURES.has(feature) ? feature : "";
}

function normalizeLanguage(language) {
  return ALLOWED_LANGUAGES.has(language) ? language : "";
}

function normalizeUuid(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmed)
    ? trimmed
    : "";
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    const error = new Error(`${name} is not configured.`);
    error.statusCode = 503;
    throw error;
  }
  return value;
}

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    },
    body: JSON.stringify(body)
  };
}
