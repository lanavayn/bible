import notificationCore from "./_daily-verse-notification-core.js";

const { getCurrentDailyVerse } = notificationCore;
const MAX_FACEBOOK_REFLECTION_LENGTH = 90;
const MAX_FACEBOOK_INTRO_WORDS = 5;

function normalizeLanguage(value) {
  return String(value || "").trim().toLowerCase() === "ru" ? "ru" : "en";
}

function buildFacebookVerseIntro(text, reference, language) {
  const normalizedText = String(text || "").trim().replace(/\s+/g, " ");
  const words = normalizedText.match(/\S+/gu) || [];
  let excerpt = normalizedText;
  if (words.length > MAX_FACEBOOK_INTRO_WORDS) {
    excerpt = `${words.slice(0, MAX_FACEBOOK_INTRO_WORDS).join(" ").replace(/[\p{P}\p{S}]+$/u, "")}…`;
  }
  const heading = language === "ru" ? "Стих дня" : "Daily Verse";
  return `${heading} — ${reference} — ${excerpt}`;
}

function buildDailyVerseJson(selection, language, origin) {
  const verse = selection?.verse;
  if (!verse) return null;

  const text = language === "ru" ? verse.text_ru : verse.text_en;
  const reference = language === "ru" ? verse.reference_ru : verse.reference_en;
  const reflectionValue = language === "ru" ? verse.interpretation_ru : verse.interpretation_en;
  const reflection = typeof reflectionValue === "string" ? reflectionValue.trim() : "";
  const shortReflection = reflection.length <= MAX_FACEBOOK_REFLECTION_LENGTH ? reflection : "";
  if (!String(text || "").trim() || !String(reference || "").trim()) return null;

  const languagePath = language === "ru" ? "/ru/" : "/";
  const baseUrl = origin.replace(/\/+$/, "");
  const verseUrl = `${baseUrl}${languagePath}?day=${encodeURIComponent(selection.day)}`;
  const facebookVerseIntro = buildFacebookVerseIntro(text, reference, language);
  return {
    date: selection.expectedDateKey,
    day: Number(selection.day),
    id: verse.id,
    language,
    text,
    reference,
    verseUrl,
    imageUrl: `${baseUrl}/og-image.png`,
    facebookPostText: [
      `${facebookVerseIntro}\n${verseUrl}`,
      text,
      shortReflection
    ].filter(Boolean).join("\n\n")
  };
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

  const language = normalizeLanguage(requestUrl.searchParams.get("lang"));
  const selection = getCurrentDailyVerse(new Date());
  const result = buildDailyVerseJson(selection, language, requestUrl.origin);

  if (!result) {
    return Response.json({ error: "The Daily Verse is not available." }, { status: 503 });
  }

  return Response.json(result, {
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

export { buildDailyVerseJson, buildFacebookVerseIntro, normalizeLanguage };
