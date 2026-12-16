const DAILY_VERSE_OG_TITLE = "Verse of the Day — Scripture Explains Scripture";

function escapeHtmlAttribute(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function updateMetaTag(html, property, value) {
  const tagPattern = /<meta\b[^>]*>/gi;
  return html.replace(tagPattern, (tag) => {
    const propertyMatch = tag.match(/\bproperty\s*=\s*(["'])(.*?)\1/i);
    if (propertyMatch?.[2]?.toLowerCase() !== property) return tag;

    const escapedValue = escapeHtmlAttribute(value);
    const contentPattern = /\bcontent\s*=\s*(["'])(.*?)\1/i;
    if (contentPattern.test(tag)) {
      return tag.replace(contentPattern, (_match, quote) => `content=${quote}${escapedValue}${quote}`);
    }
    return tag.replace(/\s*\/?\s*>$/, ` content="${escapedValue}">`);
  });
}

async function handler(request, context) {
  const url = new URL(request.url);
  const day = url.searchParams.get("day");
  if (request.method !== "GET" || !/^\d+$/.test(day || "") || Number(day) < 1) {
    return context.next();
  }

  const response = await context.next();
  if (!/^text\/html\b/i.test(response.headers.get("content-type") || "")) return response;

  const html = await response.text();
  const dailyVerseUrl = new URL(url.pathname, url.origin);
  dailyVerseUrl.searchParams.set("day", day);
  const updatedHtml = updateMetaTag(
    updateMetaTag(html, "og:title", DAILY_VERSE_OG_TITLE),
    "og:url",
    dailyVerseUrl.toString()
  );

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-md5");
  headers.delete("etag");
  return new Response(updatedHtml, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export const config = { path: ["/", "/ru", "/ru/"] };
export { DAILY_VERSE_OG_TITLE, handler as default, updateMetaTag };
