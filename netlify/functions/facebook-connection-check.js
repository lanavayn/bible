const crypto = require("node:crypto");

const GRAPH_API_BASE = "https://graph.facebook.com/v27.0";
const EXPECTED_PAGE_NAME = "Bible for All.ca";
const EXPECTED_PAGE_ID = "1444739262063340";
const EXPECTED_PUBLISHING_PERMISSIONS = [
  "pages_manage_posts",
  "pages_read_engagement",
  "pages_show_list"
];
const GRAPH_TIMEOUT_MS = 8000;

exports.handler = async event => {
  if (String(event?.httpMethod || "").toUpperCase() !== "GET") {
    return jsonResponse(405, { ok: false, error: "Method not allowed." }, { Allow: "GET" });
  }

  const expectedTestToken = process.env.NOTIFICATION_TEST_TOKEN;
  if (!expectedTestToken) {
    return jsonResponse(503, { ok: false, error: "The connection-check authorization is not configured." });
  }

  const authorization = getHeader(event.headers, "authorization");
  if (!hasBearerToken(authorization, expectedTestToken)) {
    return jsonResponse(401, { ok: false, error: "Unauthorized." });
  }

  const pageAccessToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  const configuredPageId = String(process.env.FACEBOOK_PAGE_ID || "").trim();
  if (!pageAccessToken || !/^\d{5,30}$/.test(configuredPageId)) {
    return jsonResponse(503, {
      ok: false,
      error: "Facebook Page connection settings are missing or invalid.",
      tokenValid: null,
      pageMatches: null,
      permissions: unavailablePermissions("Facebook Page settings are not configured.")
    });
  }

  if (configuredPageId !== EXPECTED_PAGE_ID) {
    return jsonResponse(409, {
      ok: false,
      error: "FACEBOOK_PAGE_ID does not match the expected Bible for All.ca Page ID.",
      tokenValid: null,
      configuredPageId,
      configuredPageIdMatchesExpected: false,
      pageMatches: false,
      permissions: unavailablePermissions("The configured Page ID does not match the expected Page.")
    });
  }

  let phase = "token_identity";
  try {
    const tokenIdentity = await graphGet("/me", { fields: "id,name" }, pageAccessToken);
    if (!tokenIdentity.ok || !tokenIdentity.body?.id) {
      console.error("[Facebook connection check] Meta did not verify the Page token identity.", {
        phase: "token_identity",
        providerStatus: tokenIdentity.status,
        providerErrorCode: getGraphErrorCode(tokenIdentity.body)
      });
      return jsonResponse(502, {
        ok: false,
        error: "Facebook rejected the Page access token or did not return its identity.",
        phase: "token_identity",
        tokenValid: false,
        pageMatches: null,
        providerStatus: tokenIdentity.status,
        providerErrorCode: getGraphErrorCode(tokenIdentity.body),
        permissions: unavailablePermissions("The token identity could not be verified.")
      });
    }

    phase = "page_lookup";
    const pageLookup = await graphGet(`/${encodeURIComponent(configuredPageId)}`, { fields: "id,name" }, pageAccessToken);
    const page = pageLookup.ok && pageLookup.body?.id
      ? {
          id: String(pageLookup.body.id),
          name: typeof pageLookup.body.name === "string" ? pageLookup.body.name : null
        }
      : null;
    const pageIdMatches = String(tokenIdentity.body.id) === EXPECTED_PAGE_ID
      && page?.id === EXPECTED_PAGE_ID;
    const pageNameMatches = normalizeName(tokenIdentity.body.name) === normalizeName(EXPECTED_PAGE_NAME)
      && normalizeName(page?.name) === normalizeName(EXPECTED_PAGE_NAME);
    const identityMatches = pageIdMatches && pageNameMatches;

    phase = "page_token_permissions";
    const permissionResult = await graphGet("/me/permissions", {}, pageAccessToken);
    const permissions = summarizePermissions(permissionResult);

    return jsonResponse(identityMatches ? 200 : 409, {
      ok: identityMatches,
      tokenValid: true,
      configuredPageId,
      configuredPageIdMatchesExpected: true,
      tokenIdentity: {
        id: String(tokenIdentity.body.id),
        name: typeof tokenIdentity.body.name === "string" ? tokenIdentity.body.name : null
      },
      page: page || {
        id: null,
        name: null
      },
      pageIdMatches,
      pageMatches: pageIdMatches && pageNameMatches,
      pageNameMatches,
      expectedPage: {
        id: configuredPageId,
        name: EXPECTED_PAGE_NAME
      },
      permissions,
      publishingReady: permissions.allRequiredGranted,
      ...(identityMatches ? {} : { error: "The configured token and Page ID do not identify the expected Facebook Page." })
    });
  } catch (error) {
    const failure = error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "network_error";
    console.error("[Facebook connection check] Graph API request failed.", { phase, failure });
    return jsonResponse(502, {
      ok: false,
      error: "The read-only Facebook Graph API check could not be completed.",
      phase,
      tokenValid: null,
      pageMatches: null,
      failure,
      permissions: unavailablePermissions("The Graph API request could not be completed.")
    });
  }
};

async function graphGet(path, query, accessToken) {
  const url = new URL(`${GRAPH_API_BASE}${path}`);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json"
    },
    signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
    redirect: "error"
  });
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { ok: response.ok, status: response.status, body };
}

function summarizePermissions(result) {
  if (!result.ok || !Array.isArray(result.body?.data)) {
    const unsupportedForPageToken = getGraphErrorCode(result.body) === 100;
    return unavailablePermissions("Meta did not expose token permissions for this Page access token.", {
      providerStatus: result.status,
      providerErrorCode: getGraphErrorCode(result.body),
      ...(unsupportedForPageToken ? {
        verificationHint: "Meta rejected /me/permissions for this token. Verify granted scopes with /debug_token using the same Meta app, then confirm Page-targeted granular scopes include the expected Page ID."
      } : {})
    });
  }

  const granted = new Set(
    result.body.data
      .filter(item => item?.status === "granted" && typeof item.permission === "string")
      .map(item => item.permission)
  );
  const declined = new Set(
    result.body.data
      .filter(item => item?.status === "declined" && typeof item.permission === "string")
      .map(item => item.permission)
  );
  const permissions = Object.fromEntries(EXPECTED_PUBLISHING_PERMISSIONS.map(permission => [
    permission,
    granted.has(permission) ? "granted" : declined.has(permission) ? "declined" : "not_granted"
  ]));

  return {
    status: "verified",
    requiredForPublishing: permissions,
    allRequiredGranted: Object.values(permissions).every(status => status === "granted")
  };
}

function unavailablePermissions(reason, details = {}) {
  return {
    status: "unavailable",
    requiredForPublishing: Object.fromEntries(EXPECTED_PUBLISHING_PERMISSIONS.map(permission => [permission, "unknown"])),
    allRequiredGranted: null,
    reason,
    ...details
  };
}

function hasBearerToken(header, expectedToken) {
  if (typeof header !== "string") return false;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match || !match[1]) return false;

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
  return typeof value === "string" ? value.trim().toLocaleLowerCase("en-US") : "";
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
