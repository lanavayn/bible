import notificationCore from "./_daily-verse-notification-core.js";
import imageRenderer from "./_daily-verse-image-renderer.js";

const { getDailyVerseSelectionById } = notificationCore;
const { renderDailyVersePng } = imageRenderer;

function normalizeLanguage(value) {
  return String(value || "").trim().toLowerCase() === "ru" ? "ru" : "en";
}

export default async function handler(request) {
  if (request?.method && request.method.toUpperCase() !== "GET") {
    return Response.json({ error: "Method not allowed." }, { status: 405 });
  }

  let requestUrl;
  try {
    requestUrl = new URL(request.url);
  } catch {
    return Response.json({ error: "A valid request URL is required." }, { status: 400 });
  }

  const day = Number(requestUrl.searchParams.get("day"));
  if (!Number.isInteger(day) || day <= 0) {
    return Response.json({ error: "A positive numeric day is required." }, { status: 400 });
  }

  const language = normalizeLanguage(requestUrl.searchParams.get("lang"));
  const selection = getDailyVerseSelectionById(day);
  const verse = selection.verse;
  if (!verse) return Response.json({ error: "Daily Verse not found." }, { status: 404 });

  const text = language === "ru" ? verse.text_ru : verse.text_en;
  const reference = language === "ru" ? verse.reference_ru : verse.reference_en;
  if (!String(text || "").trim() || !String(reference || "").trim()) {
    return Response.json({ error: "Daily Verse text is unavailable for this language." }, { status: 404 });
  }

  try {
    const png = renderDailyVersePng({ text, reference, language });
    return new Response(png, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Content-Length": String(png.byteLength),
        "Cache-Control": "public, max-age=86400"
      }
    });
  } catch (error) {
    console.error("[Bible for All] Daily Verse image generation failed.", error);
    return Response.json({ error: "Unable to generate the Daily Verse image." }, { status: 500 });
  }
}

export { normalizeLanguage };
