import { buildBibleLink, isOldTestamentBook } from "./bibleLinks.js";
import "./bible-chronology.js";
import "./daily-verse-selector.js";
import { addInlineWordHelp } from "./inline-word-help.js";
import { initExpandablePassages, renderExpandablePassage } from "./expandable-passage.js";
import { initFeedbackControls, renderFeedbackControls } from "./feedback.js";

const LEGACY_START_DATE = "2026-05-10";
const { addDaysToDateKey, getTorontoDateKey, selectQuestionRotation } = globalThis.DailyVerseSelector;

function getLegacyQuestionId(dateKey) {
  const startMs = Date.parse(`${LEGACY_START_DATE}T00:00:00.000Z`);
  const dateMs = Date.parse(`${dateKey}T00:00:00.000Z`);
  return Math.floor((dateMs - startMs) / 86400000) + 1;
}

function getQuestionSelection(dateKey, rotationConfig) {
  if (dateKey < rotationConfig.rotationStartDate) {
    return {
      dateKey,
      questionId: getLegacyQuestionId(dateKey),
      source: "legacy",
      skipReason: null
    };
  }

  return selectQuestionRotation({ date: dateKey, rotationConfig });
}

window.renderQuestionOfDay = async function renderQuestionOfDay(rootId = "question-of-day") {
  const root = document.getElementById(rootId);
  if (!root) return;

  const reopenBtn = document.getElementById("question-reopen");

  if (reopenBtn && !reopenBtn.dataset.bound) {
    reopenBtn.dataset.bound = "true";

    reopenBtn.addEventListener("click", () => {
        root.style.display = "block";
        reopenBtn.style.display = "none";
        root.scrollIntoView({ behavior: "smooth" });
    });
  }

  const lang = document.documentElement.lang?.startsWith("ru") ? "ru" : "en";

  root.innerHTML = `<div>Loading...</div>`;

  try {
    const jsonPaths = [
      "/data/questions/question-1-30.json",
      "/data/questions/question-31-60.json",
      "/data/questions/question-61-90.json",      
      "/data/questions/question-91-120.json",
      "/data/questions/question-121-150.json"
    ];
    
    let questions = [];
    
    for (const path of jsonPaths) {
      const response = await fetch(path, { cache: "no-store" });
    
      if (!response.ok) {
        throw new Error(`Failed to load ${path}`);
      }
    
      const data = await response.json();
      const fileQuestions = Array.isArray(data?.questions) ? data.questions : [];
      questions = questions.concat(fileQuestions);
    }
    
    const rotationResponse = await fetch("/data/questions/question-rotation.json", { cache: "no-store" });
    if (!rotationResponse.ok) {
      throw new Error("Failed to load Question rotation configuration");
    }

    const rotationConfig = await rotationResponse.json();
    const todayDateKey = getTorontoDateKey(new Date());
    const todaySelection = getQuestionSelection(todayDateKey, rotationConfig);
    const todayIndex = questions.findIndex(question =>
      Number(question.day) === Number(todaySelection.questionId)
    );

    const hasRealToday = todayIndex !== -1;
    const searchableQuestionIds = new Set(
      todayDateKey < rotationConfig.rotationStartDate
        ? questions
            .filter(question => Number(question.day) <= Number(todaySelection.questionId))
            .map(question => Number(question.day))
        : rotationConfig.slots.filter(Number.isInteger)
    );

    for (const assignment of Object.values(rotationConfig.reserved || {})) {
      const questionId = Number(assignment?.questionId);
      if (Number.isInteger(questionId) && questionId > 0
        && (!assignment.activeFrom || todayDateKey >= assignment.activeFrom)) {
        searchableQuestionIds.add(questionId);
      }
    }

    function getQuestionIndexForDate(dateKey) {
      const selection = getQuestionSelection(dateKey, rotationConfig);
      return questions.findIndex(question => Number(question.day) === Number(selection.questionId));
    }

    function getNavigationDateForQuestion(questionId) {
      const legacyDateKey = addDaysToDateKey(LEGACY_START_DATE, Number(questionId) - 1);
      return legacyDateKey < rotationConfig.rotationStartDate
        ? legacyDateKey
        : todaySelection.dateKey;
    }

    let currentDateKey = todaySelection.dateKey;
    let currentIndex = todayIndex;
    const requestedQuestion = getPositiveQueryNumber("question");
    if (requestedQuestion !== null) {
      const requestedIndex = questions.findIndex(question =>
        Number(question.day) === requestedQuestion
      );

      if (requestedIndex !== -1) {
        currentIndex = requestedIndex;
        currentDateKey = getNavigationDateForQuestion(questions[requestedIndex].day);
      }
    }

    if (currentIndex === -1) {
      console.warn("Bible Question selection is unavailable.", todaySelection);
      root.innerHTML = `<div class="daily-verse-empty">${lang === "ru" ? "Вопрос из Библии пока недоступен." : "Bible Question is not available yet."}</div>`;
      return;
    }

    function renderCard(index) {
      const q = questions[index];
      const isToday = currentDateKey === todaySelection.dateKey;

      const question = q[`question_${lang}`];
      const text = q[`text_${lang}`];
      const answer = q[`answer_${lang}`];
      const reference = q[`reference_${lang}`];

      const verseRef = q?.verse_ref_lang?.[lang] || q?.verse_ref || null;
      const bibleLink = buildBibleLink(verseRef, lang);
      const openBibleLabel = lang === "ru" ? "Открыть в Библии" : "Open in Bible";
      const mainBibleIconLink = bibleLink
        ? `<a
             href="${escapeHtml(bibleLink)}"
             target="_blank"
             rel="noopener noreferrer"
             class="scripture-book-link main-book-link daily-verse-book-link"
             title="${escapeHtml(openBibleLabel)}"
           >
             <span class="book-icon">📖</span>
           </a>`
        : "";
      const verseReferenceInlineHtml = reference
        ? `
          <span class="daily-verse-inline-reference">
            <span class="daily-verse-inline-reference-text">${renderChronologyReference(reference, verseRef, lang)}</span>
            ${mainBibleIconLink}
            <span class="daily-reference-dash">—</span>
          </span>
        `
        : "";
      const {
        firstPart: mainVerseFirstPart,
        remainingPart: mainVerseRemainingPart
      } = splitQuestionRelatedVerseLine(text);
      const shownHelpDefinitions = new Set();
      const mainVerseFirstPartHasLordHelp = hasEnglishOldTestamentLordHelp(mainVerseFirstPart, lang, verseRef);
      const mainVerseHtml = `${addQuestionCreationHelp(mainVerseFirstPart, lang, verseRef, { shownDefinitions: shownHelpDefinitions })}${mainVerseRemainingPart ? `<span class="daily-main-verse-remaining"> ${addQuestionCreationHelp(mainVerseRemainingPart, lang, verseRef, { suppressOldTestamentLordHelp: mainVerseFirstPartHasLordHelp, shownDefinitions: shownHelpDefinitions })}</span>` : ""}`;

      const previousDateKey = addDaysToDateKey(currentDateKey, -1);
      const previousIndex = getQuestionIndexForDate(previousDateKey);
      const nextDateKey = addDaysToDateKey(currentDateKey, 1);
      const nextIndex = getQuestionIndexForDate(nextDateKey);
      const tomorrowSelection = isToday
        ? getQuestionSelection(nextDateKey, rotationConfig)
        : null;
      const tomorrowQuestion = tomorrowSelection
        ? questions.find(candidate => Number(candidate.day) === Number(tomorrowSelection.questionId))
        : null;
      const tomorrowQuestionText = tomorrowQuestion?.[`question_${lang}`] || "";
      const tomorrowQuestionPreview = getTomorrowPreview(tomorrowQuestionText, 4);
      const prevArrowHtml = previousIndex !== -1
        ? `<button class="dv-arrow dv-left dv-arrow-date dv-prev" type="button">‹</button>`
        : `<span class="dv-arrow-placeholder dv-arrow-date-placeholder"></span>`;
      const nextArrowHtml = !isToday && nextIndex !== -1
        ? `<button class="dv-arrow dv-right dv-arrow-date dv-next" type="button">›</button>`
        : `<span class="dv-arrow-placeholder dv-arrow-date-placeholder"></span>`;

      root.innerHTML = `
      <div class="daily-verse-card">

        <div class="daily-card-kicker">
          <span class="daily-card-kicker-title">
            <span aria-hidden="true">💬</span>
            ${lang === "ru" ? "Вопрос из Библии" : "Bible Question"}
          </span>
        </div>

        <div class="daily-verse-date-row">
          ${prevArrowHtml}

          <div class="daily-verse-date-center">
            <div class="daily-verse-date">
              <span class="daily-day-badge">
                ${lang === "ru" 
                  ? `Вопрос ${q.day}${isToday ? " · Сегодня" : ""}`
                  : `Question ${q.day}${isToday ? " · Today" : ""}`
                }
              </span>
            </div>

            <div class="daily-verse-date-jumps">

            ${
              hasRealToday && todayIndex >= 0 && !isToday
                ? `<button class="dv-jump-btn dv-jump-today" type="button">
                    ${lang === "ru" ? "Сегодня" : "Today"}
                  </button>`
                : ""
            }

            <button class="dv-jump-btn question-search-open" type="button">
              🔍 ${lang === "ru" ? "Найти вопрос" : "Find a Question"}
            </button>

            ${
              tomorrowQuestionPreview
                ? `
                <div class="daily-tomorrow-wrap">

                  <button
                    class="dv-jump-btn question-tomorrow-btn"
                    type="button"
                    aria-expanded="false"
                  >
                    🔜 ${lang === "ru" ? "Завтра" : "Tomorrow"}
                  </button>

                  <span
                    class="footer-help-inline question-tomorrow-box"
                    hidden
                  >
                    <span class="footer-help-box daily-help-box tomorrow-help-box">

                      <button
                        class="footer-help-close question-tomorrow-close"
                        type="button"
                        aria-label="${lang === "ru" ? "Закрыть" : "Close"}"
                      >
                        ×
                      </button>

                      <strong>
                        ${lang === "ru"
                          ? "Вопрос на завтра:"
                          : "Question for tomorrow:"}
                      </strong>
                      <br>

                      ${escapeHtml(tomorrowQuestionPreview)}

                    </span>
                  </span>

                </div>
                `
                : ""
            }

          </div>  
          </div>

          ${nextArrowHtml}
        </div>
            <button
                class="dv-close"
                type="button"
                aria-label="${lang === "ru" ? "Закрыть" : "Close"}"
                title="${lang === "ru" ? "Закрыть" : "Close"}"
        >×</button>

        <div class="daily-verse-title-inline">
          <span class="daily-title-main">
            <span class="daily-verse-title-text">
              ${question}
            </span>
          </span>
        </div>

        <div class="daily-verse-subtitle-row daily-verse-subtitle-row--plain">
          <div class="daily-verse-subtitle">
            ${lang === "ru" ? "Пусть Писание объясняет Писание" : "Let Scripture explain Scripture"}
    
            <button
              class="footer-help-btn question-motto-help-btn"
              type="button"
              aria-expanded="false"
              aria-label="${lang === "ru" ? "Подробнее" : "More info"}"
            >i</button>
    
            <span class="footer-help-inline question-motto-help-inline" hidden>
              <span class="footer-help-box daily-help-box">
                <button
                  class="footer-help-close question-motto-help-close"
                  type="button"
                  aria-label="${lang === "ru" ? "Закрыть" : "Close"}"
                >×</button>
                ${
                  lang === "ru"
                    ? "Короткий вопрос, основной стих и связанные места помогают понять тему через само Писание."
                    : "A short question, main verse, and related passages help explain the topic through Scripture itself."
                }
              </span>
            </span>
          </div>
        </div>  
    
        <blockquote class="daily-verse-text">
          ${renderExpandablePassage(`<span class="daily-main-verse-line-anchor">${verseReferenceInlineHtml}</span>${mainVerseHtml}`, lang, `daily-question-${q.day}-main`, "expandable-passage--main")}
        </blockquote>
    
        <div class="scripture-note-box">
          <p class="scripture-interpretation">
            <strong>${lang === "ru" ? "Размышление:" : "Reflection:"}</strong>
            ${addQuestionCreationHelp(answer, lang, verseRef, { suppressOldTestamentLordHelp: true, shownDefinitions: shownHelpDefinitions })}
          </p>
    
          ${
            q.related && q.related.length
              ? `
              <div class="scripture-related-block">
                <p class="scripture-related-title">
                  <strong>${lang === "ru" ? "См. также в Писании:" : "See also in Scripture:"}</strong>
                </p>
                <ul class="scripture-related-list">
                  ${q.related.map((rel, relatedIndex) => {
                    const ref = rel["reference_" + lang] || "";
                    const relText = rel["text_" + lang] || "";
                    const relVerseRef =
                      rel?.verse_ref_lang?.[lang] || rel?.verse_ref || null;
                    const { firstPart, remainingPart } = splitQuestionRelatedVerseLine(relText);
                    const firstPartHasLordHelp = hasEnglishOldTestamentLordHelp(firstPart, lang, relVerseRef);
                    const link = buildBibleLink(relVerseRef, lang);
                    const passageHtml = `<span class="scripture-related-line-anchor">
                      <span class="scripture-related-ref">${renderChronologyReference(ref, relVerseRef, lang)}</span>
                      ${link
                        ? `<a class="scripture-book-link" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" title="${lang === "ru" ? "Открыть стих в Библии" : "Open verse in Bible"}">📖</a>`
                        : ""}
                      <span class="scripture-related-text scripture-related-dash">—</span>
                      <span class="scripture-related-text">${addQuestionCreationHelp(firstPart, lang, relVerseRef, { shownDefinitions: shownHelpDefinitions })}${remainingPart ? ` <span class="scripture-related-text scripture-related-text-remaining">${addQuestionCreationHelp(remainingPart, lang, relVerseRef, { suppressOldTestamentLordHelp: firstPartHasLordHelp, shownDefinitions: shownHelpDefinitions })}</span>` : ""}</span>
                    </span>`;
    
                    return `
                      <li class="scripture-related-item">
                        ${renderExpandablePassage(passageHtml, lang, `daily-question-${q.day}-related-${relatedIndex}`, "expandable-passage--related")}
                      </li>
                    `;
                  }).join("")}
                </ul>
              </div>
              `
              : ""
          }
        </div>

        ${renderFeedbackControls({
          contentType: "daily-question",
          contentId: q.day,
          language: lang
        })}
    
      </div>
    `;

      initExpandablePassages(root, lang);

      const closeBtn = root.querySelector(".dv-close");
      const searchOpenBtn = root.querySelector(".question-search-open");
      const jumpTodayBtn = root.querySelector(".dv-jump-today");
      bindQuestionChronologyReferences(root);
      initFeedbackControls(root);

      function closeAllQuestionHelp(exceptInline = null) {
        window.PopupManager?.closeAll({ except: exceptInline });

        document.querySelectorAll(".footer-help-inline").forEach(inline => {
          if (inline !== exceptInline) {
            inline.setAttribute("hidden", "");
          }
        });
      
        document.querySelectorAll(".footer-help-btn, .question-tomorrow-btn").forEach(btn => {
          btn.setAttribute("aria-expanded", "false");
        });
      }
      
      function toggleQuestionHelp(btn, inline) {
        if (!btn || !inline) return;
      
        const willOpen = inline.hasAttribute("hidden");
      
        closeAllQuestionHelp(inline);
      
        if (willOpen) {
          inline.removeAttribute("hidden");
          btn.setAttribute("aria-expanded", "true");
        } else {
          inline.setAttribute("hidden", "");
          btn.setAttribute("aria-expanded", "false");
        }
      }

      if (searchOpenBtn) {
        searchOpenBtn.addEventListener("click", () => {
          openQuestionSearch();
        });
      }

        if (jumpTodayBtn) {
          jumpTodayBtn.addEventListener("click", () => {
            if (todayIndex >= 0) {
              currentIndex = todayIndex;
              currentDateKey = todaySelection.dateKey;
              updateQueryNumber("question", questions[currentIndex]?.day);
              renderCard(currentIndex);
          }
        });
      }
      const mottoHelpBtn = root.querySelector(".question-motto-help-btn");
        const mottoHelpInline = root.querySelector(".question-motto-help-inline");
        const mottoHelpClose = root.querySelector(".question-motto-help-close");

        if (mottoHelpBtn && mottoHelpInline) {
          mottoHelpBtn.addEventListener("click", () => {
            toggleQuestionHelp(mottoHelpBtn, mottoHelpInline);
          });
        }

        if (mottoHelpClose && mottoHelpInline && mottoHelpBtn) {
        mottoHelpClose.addEventListener("click", () => {
            mottoHelpInline.setAttribute("hidden", "");
            mottoHelpBtn.setAttribute("aria-expanded", "false");
        });
        }

        const tomorrowBtn = root.querySelector(".question-tomorrow-btn");
        const tomorrowBox = root.querySelector(".question-tomorrow-box");
        const tomorrowClose = root.querySelector(".question-tomorrow-close");

        if (tomorrowBtn && tomorrowBox) {
          tomorrowBtn.addEventListener("click", () => {
            toggleQuestionHelp(tomorrowBtn, tomorrowBox);
          });
        }

        if (tomorrowClose && tomorrowBox && tomorrowBtn) {
          tomorrowClose.addEventListener("click", () => {
            tomorrowBox.setAttribute("hidden", "");
            tomorrowBtn.setAttribute("aria-expanded", "false");
          });
        }

        root.querySelectorAll(".question-creation-help-btn").forEach(btn => {
          const inline = btn.nextElementSibling;
          if (!inline) return;
        
          btn.addEventListener("click", () => {
            toggleQuestionHelp(btn, inline);
          });
        });
        
        root.querySelectorAll(".question-creation-help-close").forEach(closeBtn => {
          closeBtn.addEventListener("click", () => {
            const inline = closeBtn.closest(".question-creation-help-inline");
            const btn = inline?.previousElementSibling;
        
            if (inline) inline.setAttribute("hidden", "");
            if (btn) btn.setAttribute("aria-expanded", "false");
          });
        });
        
        if (closeBtn) {
          closeBtn.addEventListener("click", () => {
            root.innerHTML = "";
        
            document.querySelectorAll(".dv-reopen-btn").forEach(btn => {
              btn.classList.remove("is-active", "is-muted");
              btn.setAttribute("aria-selected", "false");
            });
        
            const reopenBtn = document.getElementById("question-reopen");
            if (reopenBtn) {
              reopenBtn.textContent = lang === "ru" ? "💬 Вопрос из Библии" : "💬 Bible Question";
              reopenBtn.style.display = "inline-block";
            }
          });
        }

      const prevBtn = root.querySelector(".dv-prev");
      if (prevBtn) {
        prevBtn.addEventListener("click", () => {
          currentIndex = previousIndex;
          currentDateKey = previousDateKey;
          updateQueryNumber("question", questions[currentIndex]?.day);
          renderCard(currentIndex);
        });
      }

      const nextBtn = root.querySelector(".dv-next");
      if (nextBtn) {
        nextBtn.addEventListener("click", () => {
          currentIndex = nextIndex;
          currentDateKey = nextDateKey;
          updateQueryNumber("question", questions[currentIndex]?.day);
          renderCard(currentIndex);
        });
      }
    }
    function openQuestionSearch() {
      const availableQuestions = questions
        .map((question, index) => ({ question, index }))
        .filter(item => searchableQuestionIds.has(Number(item.question.day)));
    
      let overlay = document.getElementById("question-search-overlay");
    
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "question-search-overlay";
        overlay.className = "daily-verse-search-overlay";
        document.body.appendChild(overlay);
      }
    
      const title = lang === "ru" ? "Найти вопрос" : "Find a Question";
      const searchLabel = lang === "ru" ? "Поиск по слову" : "Search by word";
      const searchPlaceholder = lang === "ru"
        ? "Например: вера, грех, молитва..."
        : "Example: faith, sin, prayer...";
    
      const jumpLabel = lang === "ru" ? "Перейти к дню" : "Go to Day";
      const openLabel = lang === "ru" ? "Открыть" : "Open";
      const listLabel = lang === "ru" ? "Список вопросов" : "List of questions";
    
      const dayNotAvailable = lang === "ru"
        ? `Выберите день от 1 до ${availableQuestions.length}.`
        : `Please select a day from 1 to ${availableQuestions.length}.`;
    
      overlay.innerHTML = `
        <div class="daily-verse-search-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
          <button class="daily-verse-search-close" type="button" aria-label="${lang === "ru" ? "Закрыть" : "Close"}">×</button>
    
          <h2 class="daily-verse-search-title">🔍 ${escapeHtml(title)}</h2>
    
          <label class="daily-verse-search-label" for="questionSearchInput">
            ${escapeHtml(searchLabel)}
          </label>
    
          <div class="daily-verse-input-row">
            <input
              id="questionSearchInput"
              class="daily-verse-search-input"
              type="search"
              placeholder="${escapeHtml(searchPlaceholder)}"
            >
            <button
              class="daily-verse-inline-search-btn question-word-search-btn"
              type="button"
              aria-label="${escapeHtml(searchLabel)}"
              title="${escapeHtml(searchLabel)}"
            >
              🔍
            </button>
          </div>
    
          <div class="daily-verse-jump-box">
            <label class="daily-verse-search-label" for="questionDayInput">
              ${escapeHtml(jumpLabel)}
            </label>
    
            <div class="daily-verse-input-row">
              <input
                id="questionDayInput"
                class="daily-verse-day-input"
                type="number"
                min="1"
                max="${escapeHtml(String(availableQuestions.length))}"
                placeholder="${lang === "ru"
                  ? `Выберите день 1–${availableQuestions.length}`
                  : `Select day 1–${availableQuestions.length}`}"
              >
              <button
                class="daily-verse-inline-search-btn question-day-open"
                type="button"
                aria-label="${escapeHtml(openLabel)}"
                title="${escapeHtml(openLabel)}"
              >
                🔍
              </button>
            </div>
          </div>
    
          <div class="daily-verse-search-list-title">${escapeHtml(listLabel)}</div>
          <div class="daily-verse-search-results"></div>
        </div>
      `;
    
      overlay.style.display = "flex";
    
      const closeBtn = overlay.querySelector(".daily-verse-search-close");
      const searchInput = overlay.querySelector("#questionSearchInput");
      const dayInput = overlay.querySelector("#questionDayInput");
      const dayOpenBtn = overlay.querySelector(".question-day-open");
      const wordSearchBtn = overlay.querySelector(".question-word-search-btn");
      const resultsBox = overlay.querySelector(".daily-verse-search-results");
    
      dayInput.value = "";
      dayInput.min = "1";
      dayInput.max = String(availableQuestions.length);
    
      function closeSearch() {
        overlay.style.display = "none";
      }
    
      function openQuestionByIndex(index) {
        currentIndex = index;
        currentDateKey = getNavigationDateForQuestion(questions[currentIndex].day);
        updateQueryNumber("question", questions[currentIndex]?.day);
        closeSearch();
    
        renderCard(currentIndex);
    
        requestAnimationFrame(() => {
          const card = document.querySelector("#question-of-day .daily-verse-card");
    
          if (card) {
            card.scrollIntoView({
              behavior: "smooth",
              block: "start"
            });
          }
        });
      }
    
      function getSearchText(q) {
        return [
          q.topic?.[lang],
          q[`question_${lang}`],
          q[`reference_${lang}`],
          q[`text_${lang}`],
          q[`answer_${lang}`]
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
      }
    
      function showQuestionWarning(message) {
        const existingWarning = overlay.querySelector(".daily-verse-warning");
    
        if (existingWarning) {
          existingWarning.remove();
        }
    
        const warning = document.createElement("div");
        warning.className = "daily-verse-warning";
        warning.textContent = message;
    
        const searchRow = overlay.querySelector(".daily-verse-input-row");
    
        if (searchRow) {
          searchRow.insertAdjacentElement("afterend", warning);
        }
    
        setTimeout(() => {
          warning.remove();
        }, 4000);
      }
    
      function renderResults(query = "") {
        const cleanQuery = query.trim().toLowerCase();
    
        const filtered = availableQuestions.filter(({ question }) => {
          if (!cleanQuery) return true;
          return getSearchText(question).includes(cleanQuery);
        });
    
        resultsBox.innerHTML = filtered.map(({ question, index }) => {
          const questionText = question[`question_${lang}`] || "";
          const reference = question[`reference_${lang}`] || "";
          const dayText = `${question.day}`;
          const todayText = hasRealToday && index === todayIndex
            ? `<span class="daily-verse-today-pill">${lang === "ru" ? "Сегодня" : "Today"}</span>`
            : "";
    
          return `
            <button class="daily-verse-search-item" type="button" data-index="${index}">
              <span class="daily-verse-search-line">
                <strong>${escapeHtml(dayText)}</strong>
                ${todayText}
                <span>${escapeHtml(questionText)}</span>
                <span class="daily-verse-search-colon">:</span>
                <span class="daily-verse-search-reference">${escapeHtml(reference)}</span>
              </span>
            </button>
          `;
        }).join("");
    
        resultsBox.querySelectorAll(".daily-verse-search-item").forEach(btn => {
          btn.addEventListener("click", () => {
            const index = Number(btn.dataset.index);
    
            if (!Number.isNaN(index)) {
              openQuestionByIndex(index);
            }
          });
        });
      }
    
      closeBtn.addEventListener("click", closeSearch);
    
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) {
          closeSearch();
        }
      });
    
      document.addEventListener("keydown", function handleEsc(event) {
        if (event.key === "Escape" && overlay.style.display === "flex") {
          closeSearch();
          document.removeEventListener("keydown", handleEsc);
        }
      });
    
      searchInput.addEventListener("input", () => {
        renderResults(searchInput.value);
      });
    
      wordSearchBtn.addEventListener("click", () => {
        const query = searchInput.value.trim();
    
        if (!query) {
          renderResults();
          return;
        }
    
        const hasMatches = availableQuestions.some(({ question }) => {
          return getSearchText(question).includes(query.toLowerCase());
        });
    
        if (!hasMatches) {
          showQuestionWarning(
            lang === "ru"
              ? "Такое слово не найдено."
              : "This word was not found."
          );
    
          searchInput.value = "";
          renderResults();
          return;
        }
    
        renderResults(query);
      });
    
      dayInput.addEventListener("input", () => {
        const value = Number(dayInput.value);
    
        if (value > availableQuestions.length) {
          dayInput.value = String(availableQuestions.length);
        }
    
        if (value < 1 && dayInput.value !== "") {
          dayInput.value = "1";
        }
      });
    
      dayOpenBtn.addEventListener("click", () => {
        const dayNumber = Number(dayInput.value);
        const found = availableQuestions.find(({ question }) => Number(question.day) === dayNumber);
    
        if (found) {
          openQuestionByIndex(found.index);
          return;
        }
    
        showQuestionWarning(dayNotAvailable);
      });
    
      dayInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          dayOpenBtn.click();
        }
      });
    
      renderResults();
    }

    updateQueryNumber("question", questions[currentIndex]?.day);
    renderCard(currentIndex);

  } catch (e) {
    root.innerHTML = "Error loading question";
    console.error(e);
  }
};

function renderChronologyReference(reference = "", verseRef = null, lang = "ru") {
  return window.BibleChronology?.renderReference(reference, verseRef, { lang }) || escapeHtml(reference);
}

function bindQuestionChronologyReferences(root) {
  if (!root.dataset.chronologyCloseBound) {
    root.dataset.chronologyCloseBound = "true";
    root.addEventListener("click", (event) => {
      if (window.BibleChronology?.closeFromEvent(event)) return;
    });
  }

  root.querySelectorAll(".bible-chronology-book-link").forEach((bookName) => {
    const openChronology = async () => {
      if (!window.BibleChronology) return;

      const reference = JSON.parse(bookName.dataset.chronologyReference || "null");
      const titleAnchor = bookName.closest(".daily-verse-title-inline");
      const relatedAnchor = bookName.closest(".scripture-related-line-anchor");
      const mainLineAnchor = bookName.closest(".daily-main-verse-line-anchor");
      const expandablePassage = bookName.closest(".expandable-passage");
      const verseTextAnchor = bookName.closest(".daily-verse-text");
      const useMainLineAnchor = window.matchMedia?.("(max-width: 768px)").matches;
      const target = bookName.closest(".scripture-related-ref") || bookName.closest(".daily-verse-title-text") || bookName;
      await window.BibleChronology.showReferenceDetails(reference, target, {
        insertAfter: titleAnchor || expandablePassage || relatedAnchor || (useMainLineAnchor ? mainLineAnchor : null) || verseTextAnchor || target
      });
    };

    bookName.addEventListener("click", openChronology);
    bookName.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openChronology();
    });
  });

  root.querySelectorAll("a.scripture-book-link").forEach((link) => {
    link.addEventListener("click", () => {
      window.BibleChronology?.closeOpenDetails();
    });
  });
}

function splitQuestionRelatedVerseLine(text = "") {
  const clean = String(text).replace(/\s+/g, " ").trim();
  if (!clean) return { firstPart: "", remainingPart: "" };

  const punctuationMatch = clean.match(/[,;.!?](?=\s|$)/);
  if (punctuationMatch && punctuationMatch.index >= 0) {
    const splitAt = punctuationMatch.index + punctuationMatch[0].length;
    return {
      firstPart: clean.slice(0, splitAt).trim(),
      remainingPart: clean.slice(splitAt).trim()
    };
  }

  const words = clean.split(" ");
  if (words.length <= 8) {
    return { firstPart: clean, remainingPart: "" };
  }

  return {
    firstPart: words.slice(0, 8).join(" "),
    remainingPart: words.slice(8).join(" ")
  };
}

function getPositiveQueryNumber(name) {
  const value = Number(new URLSearchParams(window.location.search).get(name));
  return Number.isInteger(value) && value > 0 ? value : null;
}

function updateQueryNumber(name, value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) return;

  const url = new URL(window.location.href);
  url.searchParams.set(name, String(number));
  if (name === "question") {
    url.searchParams.delete("day");
  }
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}

function hasEnglishOldTestamentLordHelp(text, lang, verseRef = null) {
  return lang === "en"
    && isOldTestamentBook(verseRef)
    && /\b(?:LORD|Lord|lord)\b/.test(text || "");
}

function addQuestionCreationHelp(text, lang, verseRef = null, options = {}) {
  return addInlineWordHelp(text, {
    lang,
    isOldTestament: isOldTestamentBook(verseRef) && !options.suppressOldTestamentLordHelp,
    suppressOldTestamentLordHelp: options.suppressOldTestamentLordHelp,
    includeQuestionTerms: true,
    verseRef,
    shownDefinitions: options.shownDefinitions || null,
    classes: {
      button: "question-creation-help-btn",
      inline: "question-creation-help-inline",
      box: "daily-help-box",
      close: "question-creation-help-close"
    }
  });
}

function getTomorrowPreview(text = "", words = 4) {
  const clean = String(text).replace(/\s+/g, " ").trim();

  if (!clean) return "";

  const parts = clean.split(" ");

  if (parts.length <= words) {
    return clean;
  }

  return parts.slice(0, words).join(" ") + "...";
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
