const crypto = require("node:crypto");

const GRAPH_API_BASE = "https://graph.facebook.com/v27.0";
const EXPECTED_PAGE_NAME = "Библия для всех - Bible for All.ca";
const EXPECTED_PAGE_ID = "1562435473613399";
const ENGLISH_PAGE_ID = "1444739262063340";
const REQUIRED_PUBLISHING_PERMISSIONS = ["pages_manage_posts", "pages_read_engagement", "pages_show_list"];
const GRAPH_TIMEOUT_MS = 8000;

exports.handler = async event => {
  if (String(event?.httpMethod || "").toUpperCase() !== "GET") {
    return jsonResponse(405, { ok: false, error: "Method not allowed." }, { Allow: "GET" });
  }

  const expectedTestToken = process.env.NOTIFICATION_TEST_TOKEN;
  if (!expectedTestToken) {
    return jsonResponse(503, { ok: false, error: "The connection-check authorization is not configured." });
  }
  if (!hasBearerToken(getHeader(event.headers, "authorization"), expectedTestToken)) {
    return jsonResponse(401, { ok: false, error: "Unauthorized." });
  }

  const pageAccessToken = process.env.FACEBOOK_RU_PAGE_ACCESS_TOKEN;
  const configuredPageId = String(process.env.FACEBOOK_RU_PAGE_ID || "").trim();
  if (!pageAccessToken || !/^\d{5,30}$/.test(configuredPageId)) {
    return jsonResponse(503, {
      ok: false,
      error: "Russian Facebook Page connection settings are missing or invalid.",
      tokenValid: null,
      pageMatches: null,
      permissions: unknownPermissions("Russian Page settings are not configured.")
    });
  }
  if (configuredPageId === ENGLISH_PAGE_ID) {
    return jsonResponse(409, {
      ok: false,
      error: "FACEBOOK_RU_PAGE_ID must identify the Russian Page, not the English Page.",
      configuredPageIdMatchesExpectedLanguage: false,
      tokenValid: null,
      pageMatches: false,
      permissions: unknownPermissions("The configured Page ID is the English Page ID.")
    });
  }
  if (configuredPageId !== EXPECTED_PAGE_ID) {
    return jsonResponse(409, {
      ok: false,
      error: "FACEBOOK_RU_PAGE_ID does not match the expected Russian Page ID.",
      configuredPageId,
      configuredPageIdMatchesExpected: false,
      tokenValid: null,
      pageMatches: false,
      permissions: unknownPermissions("The configured Page ID does not match the expected Russian Page ID.")
    });
  }

  let phase = "token_identity";
  try {
    const tokenIdentity = await graphGet("/me", { fields: "id,name" }, pageAccessToken);
    if (!tokenIdentity.ok || !tokenIdentity.body?.id) {
      console.error("[Facebook RU connection check] Meta did not verify the Russian Page token identity.", {
        phase,
        providerStatus: tokenIdentity.status,
        providerErrorCode: getGraphErrorCode(tokenIdentity.body)
      });
      return jsonResponse(502, {
        ok: false,
        error: "Facebook rejected the Russian Page access token or did not return its identity.",
        phase,
        tokenValid: false,
        pageMatches: null,
        providerStatus: tokenIdentity.status,
        providerErrorCode: getGraphErrorCode(tokenIdentity.body),
        permissions: unknownPermissions("The token identity could not be verified.")
      });
    }

    phase = "page_lookup";
    const pageLookup = await graphGet(`/${encodeURIComponent(configuredPageId)}`, { fields: "id,name" }, pageAccessToken);
    const page = pageLookup.ok && pageLookup.body?.id
      ? { id: String(pageLookup.body.id), name: typeof pageLookup.body.name === "string" ? pageLookup.body.name : null }
      : null;
    const pageIdMatches = String(tokenIdentity.body.id) === configuredPageId && page?.id === configuredPageId;
    const pageNameMatches = normalizeName(tokenIdentity.body.name) === normalizeName(EXPECTED_PAGE_NAME)
      && normalizeName(page?.name) === normalizeName(EXPECTED_PAGE_NAME);

    phase = "posts_read";
    const postsRead = await graphGet(`/${encodeURIComponent(configuredPageId)}/posts`, { fields: "id", limit: "1" }, pageAccessToken);

    phase = "page_token_permissions";
    const permissionsResult = await graphGet("/me/permissions", {}, pageAccessToken);
    const permissions = summarizePermissions(permissionsResult);
    const identityMatches = pageIdMatches && pageNameMatches;
    return jsonResponse(identityMatches ? 200 : 409, {
      ok: identityMatches,
      tokenValid: true,
      configuredPageId,
      tokenIdentity: {
        id: String(tokenIdentity.body.id),
        name: typeof tokenIdentity.body.name === "string" ? tokenIdentity.body.name : null
      },
      page: page || { id: null, name: null },
      pageIdMatches,
      pageNameMatches,
      pageMatches: identityMatches,
      expectedPage: { id: configuredPageId, name: EXPECTED_PAGE_NAME },
      postsRead: postsRead.ok && Array.isArray(postsRead.body?.data)
        ? { status: "available", providerStatus: postsRead.status }
        : {
            status: "unavailable",
            providerStatus: postsRead.status,
            providerErrorCode: getGraphErrorCode(postsRead.body)
          },
      permissions,
      publishingReady: permissions.allRequiredGranted,
      ...(identityMatches ? {} : { error: "The configured token and Page ID do not identify the expected Russian Facebook Page." })
    });
  } catch (error) {
    const failure = error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "network_error";
    console.error("[Facebook RU connection check] Graph API request failed.", { phase, failure });
    return jsonResponse(502, {
      ok: false,
      error: "The read-only Russian Facebook Graph API check could not be completed.",
      phase,
      tokenValid: null,
      pageMatches: null,
      failure,
      permissions: unknownPermissions("The Graph API request could not be completed.")
    });
  }
};

async function graphGet(path, query, accessToken) {
  const url = new URL(`${GRAPH_API_BASE}${path}`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
    redirect: "error"
  });
  let body = null;
  try { body = await response.json(); } catch { body = null; }
  return { ok: response.ok, status: response.status, body };
}

function summarizePermissions(result) {
  if (!result.ok || !Array.isArray(result.body?.data)) {
    return unknownPermissions("Meta did not expose token permissions for this Page access token.", {
      providerStatus: result.status,
      providerErrorCode: getGraphErrorCode(result.body)
    });
  }
  const granted = new Set(result.body.data
    .filter(item => item?.status === "granted" && typeof item.permission === "string")
    .map(item => item.permission));
  const declined = new Set(result.body.data
    .filter(item => item?.status === "declined" && typeof item.permission === "string")
    .map(item => item.permission));
  const requiredForPublishing = Object.fromEntries(REQUIRED_PUBLISHING_PERMISSIONS.map(permission => [
    permission,
    granted.has(permission) ? "granted" : declined.has(permission) ? "declined" : "not_granted"
  ]));
  return {
    status: "verified",
    requiredForPublishing,
    allRequiredGranted: Object.values(requiredForPublishing).every(status => status === "granted")
  };
}

function unknownPermissions(reason, details = {}) {
  return {
    status: "unknown",
    requiredForPublishing: Object.fromEntries(REQUIRED_PUBLISHING_PERMISSIONS.map(permission => [permission, "unknown"])),
    allRequiredGranted: null,
    reason,
    ...details
  };
}

function hasBearerToken(header, expectedToken) {
  if (typeof header !== "string") return false;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match?.[1]) return false;
  const actualHash = crypto.createHash("sha256").update(match[1], "utf8").digest();
  const expectedHash = crypto.createHash("sha256").update(expectedToken, "utf8").digest();
  return crypto.timingSafeEqual(actualHash, expectedHash);
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== "object") return "";
  const key = Object.keys(headers).find(headerName => headerName.toLowerCase() === name);
  return key ? headers[key] : "";
}

function normalizeName(value) {
  return typeof value === "string" ? value.trim().toLocaleLowerCase("ru-RU") : "";
}

function getGraphErrorCode(body) {
  const code = body?.error?.code;
  return Number.isInteger(code) ? code : null;
}

function jsonResponse(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders
    },
    body: JSON.stringify(body)
  };
}
