const fs = require("node:fs");
const path = require("node:path");
const { Resvg } = require("@resvg/resvg-js");

const IMAGE_SIZE = 1080;
const FONT_PATH = path.resolve(__dirname, "../../assets/fonts/NotoSerif-Variable.ttf");

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function characterWidth(character) {
  if (/\s/.test(character)) return 0.29;
  if (/[ilI1.,:;'!|]/.test(character)) return 0.28;
  if (/[mwMW@%&]/.test(character)) return 0.88;
  if (/[А-ЯЁЖШЩЮФЫМШ]/.test(character)) return 0.76;
  if (/[A-Z0-9]/.test(character)) return 0.64;
  if (/[а-яё]/.test(character)) return 0.55;
  if (/[a-z]/.test(character)) return 0.5;
  return 0.42;
}

function estimateTextWidth(text, fontSize) {
  return [...text].reduce((total, character) => total + characterWidth(character), 0) * fontSize * 1.08;
}

function wrapText(text, fontSize, maxWidth) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && estimateTextWidth(candidate, fontSize) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function fitVerseText(text, { maxWidth = 850, maxHeight = 430, maxFontSize = 54, minFontSize = 24 } = {}) {
  for (let fontSize = maxFontSize; fontSize >= minFontSize; fontSize -= 1) {
    const lineHeight = Math.round(fontSize * 1.42);
    const lines = wrapText(text, fontSize, maxWidth);
    if (lines.length * lineHeight <= maxHeight) return { lines, fontSize, lineHeight };
  }

  const lines = wrapText(text, minFontSize, maxWidth);
  return { lines, fontSize: minFontSize, lineHeight: Math.round(minFontSize * 1.42) };
}

function makeVerseSvg({ text, reference, language = "en" }) {
  const isRussian = language === "ru";
  const heading = isRussian ? "Стих дня" : "Verse of the Day";
  const tagline = isRussian
    ? "Пусть Писание объясняет Писание"
    : "Scripture explains Scripture";
  const fitted = fitVerseText(text);
  const verseTop = Math.round(545 - ((fitted.lines.length - 1) * fitted.lineHeight) / 2);
  const verseTspans = fitted.lines.map((line, index) =>
    `<tspan x="540" y="${verseTop + index * fitted.lineHeight}">${escapeXml(line)}</tspan>`
  ).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${IMAGE_SIZE}" height="${IMAGE_SIZE}" viewBox="0 0 ${IMAGE_SIZE} ${IMAGE_SIZE}">
    <defs>
      <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbf7ed"/><stop offset="1" stop-color="#efe4d0"/></linearGradient>
      <radialGradient id="glow"><stop offset="0" stop-color="#ffffff" stop-opacity=".76"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="1080" height="1080" fill="url(#paper)"/>
    <circle cx="540" cy="460" r="485" fill="url(#glow)"/>
    <g fill="none" stroke="#9d9b77" stroke-opacity=".2" stroke-width="2">
      <path d="M0 250 C115 275 160 365 170 470 C178 555 120 642 16 688"/>
      <path d="M170 470 C112 440 83 395 66 350 M160 520 C102 520 60 547 33 590 M167 456 C205 414 224 375 229 328"/>
      <path d="M1080 355 C970 380 920 465 910 555 C900 645 960 727 1060 770"/>
      <path d="M910 555 C964 530 996 490 1014 446 M916 602 C974 608 1014 638 1040 680 M913 542 C872 502 851 462 846 418"/>
    </g>
    <g fill="#b7a97b" fill-opacity=".25">
      <ellipse cx="94" cy="375" rx="18" ry="43" transform="rotate(-42 94 375)"/><ellipse cx="126" cy="535" rx="18" ry="43" transform="rotate(48 126 535)"/>
      <ellipse cx="985" cy="470" rx="18" ry="43" transform="rotate(42 985 470)"/><ellipse cx="958" cy="630" rx="18" ry="43" transform="rotate(-48 958 630)"/>
    </g>
    <rect x="66" y="66" width="948" height="948" rx="28" fill="none" stroke="#b49a65" stroke-opacity=".55" stroke-width="2"/>
    <path d="M450 184 H630" stroke="#b49a65" stroke-width="2"/>
    <circle cx="540" cy="184" r="5" fill="#b49a65"/>
    <text x="540" y="250" text-anchor="middle" fill="#7e6841" font-family="Noto Serif" font-size="30" letter-spacing="4">${escapeXml(heading)}</text>
    <text x="540" y="328" text-anchor="middle" fill="#263a42" font-family="Noto Serif" font-size="${fitted.fontSize}" font-weight="500">${verseTspans}</text>
    <path d="M430 795 H650" stroke="#b49a65" stroke-width="2"/>
    <text x="540" y="850" text-anchor="middle" fill="#7e6841" font-family="Noto Serif" font-size="30" font-weight="600">${escapeXml(reference)}</text>
    <text x="540" y="930" text-anchor="middle" fill="#263a42" font-family="Noto Serif" font-size="28" font-weight="600">BibleForAll.ca</text>
    <text x="540" y="974" text-anchor="middle" fill="#6f7263" font-family="Noto Serif" font-size="20">${escapeXml(tagline)}</text>
  </svg>`;
}

function renderDailyVersePng({ text, reference, language = "en" }) {
  if (!String(text || "").trim() || !String(reference || "").trim()) {
    throw new TypeError("Verse text and reference are required to generate an image.");
  }
  if (!fs.existsSync(FONT_PATH)) throw new Error("The bundled Noto Serif font is unavailable.");

  const svg = makeVerseSvg({ text, reference, language });
  const renderer = new Resvg(svg, {
    fitTo: { mode: "width", value: IMAGE_SIZE },
    font: { fontFiles: [FONT_PATH], loadSystemFonts: false, defaultFontFamily: "Noto Serif" }
  });
  return renderer.render().asPng();
}

module.exports = { IMAGE_SIZE, fitVerseText, makeVerseSvg, renderDailyVersePng };
