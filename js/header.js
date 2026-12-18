document.addEventListener("DOMContentLoaded", function () {
    const translations = {
      en: {
        title: "Welcome to the Bible for Everyone",
        back: "← Back",
        home: "🏠 Home",
        share: "📤 Share link",        
        comments: "✍️ Leave feedback",
        askQuestion: "💬 Ask a Question",
        about: "ℹ️ About the Bible",
        dailyVerseSubscription: "🔔 Get Daily Verse",
        dailyVerseSubscriptionActive: "✅ Daily Verse connected",
        dailyVerseSubscriptionChecking: "🔔 Checking Daily Verse…",
        dailyVerseSubscriptionUnavailable: "🔔 Daily Verse status unavailable",
        textSize: "Text size",
        english: "English",
        russian: "Русский"
      },
      ru: {
        title: "Добро пожаловать в мир Библии",
        back: "← Назад",
        home: "🏠 Домой",
        share: "📤 Поделиться",        
        comments: "✍️ Оставить отзыв",
        askQuestion: "💬 Задать вопрос",
        about: "ℹ️ О Библии",
        dailyVerseSubscription: "🔔 Получать стих",
        dailyVerseSubscriptionActive: "✅ Стих дня подключён",
        dailyVerseSubscriptionChecking: "🔔 Проверяем подписку…",
        dailyVerseSubscriptionUnavailable: "🔔 Статус подписки недоступен",
        textSize: "Размер текста",
        english: "English",
        russian: "Русский"
      }
    };
  
    const TEXT_SIZE_STORAGE_KEY = "bibleTextSize";
    const TEXT_SIZE_OPTIONS = ["85", "100", "115", "130"];

    const pageMap = {
      "10-commandments.html": "10-commandments.html",
      "purpose.html": "purpose.html",
      "golden-verses.html": "golden-verses.html",
      "prayfrombible.html": "prayfrombible.html",
      "about.html": "about.html",
      "index.html": "index.html",
      "salvation.html": "salvation.html",
      "comments.html": "comments.html",
      "ask-question.html": "ask-question.html",
      "privacy-policy.html": "privacy-policy.html",
      "sabbath.html": "sabbath.html"
    };
  
    let currentPage = decodeURIComponent(window.location.pathname.split("/").pop().split("?")[0]);
    currentPage = currentPage.toLowerCase();
  
    if (!currentPage || currentPage === "") {
      currentPage = "index.html";
    } else if (!currentPage.endsWith(".html")) {
      currentPage += ".html";
    }
  
    const isRu = document.documentElement.lang?.toLowerCase().startsWith("ru");
    const lang = isRu ? "ru" : "en";
    const t = translations[lang];

    function getSavedTextSize() {
      try {
        const savedValue = localStorage.getItem(TEXT_SIZE_STORAGE_KEY);
        return TEXT_SIZE_OPTIONS.includes(savedValue) ? savedValue : "100";
      } catch (error) {
        return "100";
      }
    }

    function applyTextSize(value) {
      const normalizedValue = TEXT_SIZE_OPTIONS.includes(value) ? value : "100";
      document.documentElement.setAttribute("data-text-size", normalizedValue);
      return normalizedValue;
    }

    function saveTextSize(value) {
      try {
        localStorage.setItem(TEXT_SIZE_STORAGE_KEY, value);
      } catch (error) {
        console.info("[Bible for All] Text size preference was not saved.", error);
      }
    }

    const currentTextSize = applyTextSize(getSavedTextSize());
    const isNarrowPhone = window.matchMedia("(max-width: 390px)").matches;
    const headerTitleHtml = isRu
      ? (
          isNarrowPhone
            ? "\u0414\u043e\u0431\u0440\u043e<br>\u043f\u043e\u0436\u0430\u043b\u043e\u0432\u0430\u0442\u044c \u0432<br>\u043c\u0438\u0440 \u0411\u0438\u0431\u043b\u0438\u0438"
            : "\u0414\u043e\u0431\u0440\u043e \u043f\u043e\u0436\u0430\u043b\u043e\u0432\u0430\u0442\u044c \u0432<br>\u043c\u0438\u0440 \u0411\u0438\u0431\u043b\u0438\u0438"
        )
      : t.title;
  
    const pairedPage = pageMap[currentPage] || "index.html";
  
    const homeHref = isRu ? "index.html" : "index.html";
    const aboutHref = isRu ? "about.html" : "about.html";
    const commentsHref = isRu ? "comments.html" : "comments.html";
    const askQuestionHref = isRu ? "ask-question.html" : "ask-question.html";
    const dailyVerseSubscriptionHref = isRu
      ? "/ru/#daily-verse-notifications"
      : "/#daily-verse-notifications";
  
    function withDailySelection(href) {
      const normalizedHref = href === "/index.html" ? "/" : href;
      const url = new URL(normalizedHref, window.location.origin);
      const currentParams = new URLSearchParams(window.location.search);
      if (currentParams.has("heart")) {
        url.searchParams.delete("day");
        url.searchParams.delete("question");
        url.searchParams.set("heart", currentParams.get("heart"));
        return `${url.pathname}${url.search}`;
      }
      url.searchParams.delete("heart");
      const day = Number(currentParams.get("day"));
      const question = Number(currentParams.get("question"));

      if (Number.isInteger(day) && day > 0) {
        url.searchParams.set("day", String(day));
      } else if (Number.isInteger(question) && question > 0) {
        url.searchParams.set("question", String(question));
      }

      return `${url.pathname}${url.search}${url.hash}`;
    }

    const enHrefBase = lang === "en"
      ? currentPage
      : `/${pairedPage}`;
  
    const ruHrefBase = lang === "ru"
      ? currentPage
      : (pairedPage === "index.html" ? "/ru/" : `/ru/${pairedPage}`);

    const enHref = withDailySelection(enHrefBase);
    const ruHref = withDailySelection(ruHrefBase);
  
    const showBack =
      currentPage === "about.html" ||
      currentPage === "comments.html" ||
      currentPage === "ask-question.html" ||
      currentPage === "privacy-policy.html";
    const showHome = currentPage !== "index.html";
    const showComments = currentPage !== "comments.html";
    const showAskQuestion = currentPage !== "ask-question.html";
    const showAbout = currentPage !== "about.html";
  
    const headerElement = document.getElementById("header");
    if (!headerElement) return;
  
    headerElement.innerHTML = `
      <div class="top-bar">
        <div class="top-left dropdown">
          <button class="dropbtn">☰</button>
          <div class="dropdown-content">
          ${showBack ? `<a href="#" id="menuBack">${t.back}</a>` : ""}
            ${showHome ? `<a href="${homeHref}">${t.home}</a>` : ""}
            <a href="#" class="share-button" title="${t.share}">${t.share}</a>
            ${showComments ? `<a href="${commentsHref}">${t.comments}</a>` : ""}
            ${showAskQuestion ? `<a href="${askQuestionHref}">${t.askQuestion}</a>` : ""}
            ${showAbout ? `<a href="${aboutHref}">${t.about}</a>` : ""}
            <a href="${dailyVerseSubscriptionHref}" id="menuDailyVerseSubscription">${t.dailyVerseSubscription}</a>
            <div class="menu-divider" role="separator"></div>
            <div class="menu-text-size-section">
              <div class="menu-text-size-label"><span aria-hidden="true">🔠</span><span>${t.textSize}</span></div>
              <div class="menu-text-size-options" role="group" aria-label="${t.textSize}">
                ${TEXT_SIZE_OPTIONS.map((value) => `
                  <button
                    class="text-size-option${currentTextSize === value ? " is-active" : ""}"
                    type="button"
                    data-text-size-value="${value}"
                    aria-pressed="${currentTextSize === value ? "true" : "false"}"
                  >${value}%</button>
                `).join("")}
              </div>
            </div>
          </div>
        </div>
  
        <div class="top-title">${headerTitleHtml}</div>
  
        <div class="top-right dropdown">
          <button class="dropbtn">🌐</button>
          <div class="dropdown-content lang-dropdown">
            <a href="${enHref}" id="langEn">${t.english}</a>
            <a href="${ruHref}" id="langRu">${t.russian}</a>
          </div>
        </div>
      </div>
    `;

    const dailyVerseSubscriptionLink = document.getElementById("menuDailyVerseSubscription");
    if (dailyVerseSubscriptionLink && currentPage === "index.html") {
      const updateDailyVerseSubscriptionLabel = () => {
        const notificationBox = document.querySelector('[data-notification-feature="daily-verse"]');
        const state = document.documentElement.dataset.dailyVerseNotificationState
          || notificationBox?.dataset.notificationState;
        const label = state === "enabled"
          ? t.dailyVerseSubscriptionActive
          : state === "disabled"
            ? t.dailyVerseSubscription
            : state === "unavailable"
              ? t.dailyVerseSubscriptionUnavailable
              : t.dailyVerseSubscriptionChecking;

        if (dailyVerseSubscriptionLink.textContent !== label) {
          dailyVerseSubscriptionLink.textContent = label;
        }
      };

      window.waitForDailyVerseSubscriptionState = () => {
        const notificationBox = document.querySelector('[data-notification-feature="daily-verse"]');
        const getState = () => document.documentElement.dataset.dailyVerseNotificationState
          || notificationBox?.dataset.notificationState;
        if (getState() !== "checking") {
          return Promise.resolve();
        }

        return new Promise((resolve) => {
          const observer = new MutationObserver(() => {
            if (getState() !== "checking") {
              observer.disconnect();
              resolve();
            }
          });

          observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["data-daily-verse-notification-state"]
          });
        });
      };

      updateDailyVerseSubscriptionLabel();
      new MutationObserver(updateDailyVerseSubscriptionLabel).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-notification-state", "data-daily-verse-notification-state"],
        childList: true,
        subtree: true
      });
    }

    if (dailyVerseSubscriptionLink && currentPage === "index.html") {
      dailyVerseSubscriptionLink.addEventListener("click", async (event) => {
        event.preventDefault();

        dailyVerseSubscriptionLink.closest(".dropdown")?.classList.remove("is-open");
        dailyVerseSubscriptionLink.blur();
        window.history.pushState(null, "", dailyVerseSubscriptionHref);

        if (typeof window.openDailyVerseSubscription === "function") {
          await window.openDailyVerseSubscription();
        } else {
          window.location.assign(dailyVerseSubscriptionHref);
        }
      });
    }

    window.addEventListener("pageshow", function () {
      document.querySelectorAll(".dropdown").forEach(dropdown => {
        dropdown.classList.remove("is-open");
      });
    
      document.querySelectorAll(".dropbtn").forEach(btn => {
        btn.blur();
      });
    
      if (document.activeElement && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }
    });
    
    const backBtn = document.getElementById("menuBack");
    if (backBtn) {
      backBtn.addEventListener("click", function (e) {
        e.preventDefault();
    
        document.querySelectorAll(".dropdown").forEach(dropdown => {
          dropdown.classList.remove("is-open");
        });
    
        document.querySelectorAll(".dropbtn").forEach(btn => {
          btn.blur();
        });
    
        backBtn.blur();
    
        const referrer = document.referrer;
        const sameSite = referrer && new URL(referrer).origin === window.location.origin;
    
        if (sameSite) {
          history.back();
        } else {
          window.location.href = homeHref;
        }
      });
    }
    
    const langEn = document.getElementById("langEn");
    const langRu = document.getElementById("langRu");
    const textSizeButtons = headerElement.querySelectorAll(".text-size-option");

    function syncTextSizeButtons(selectedValue) {
      textSizeButtons.forEach((button) => {
        const isActive = button.dataset.textSizeValue === selectedValue;
        button.classList.toggle("is-active", isActive);
        button.setAttribute("aria-pressed", isActive ? "true" : "false");
      });
    }

    syncTextSizeButtons(currentTextSize);

    textSizeButtons.forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();

        const selectedValue = applyTextSize(button.dataset.textSizeValue);
        saveTextSize(selectedValue);
        syncTextSizeButtons(selectedValue);
      });
    });

    async function switchLanguage(href) {
      window.location.replace(withDailySelection(href));
    }
    
    if (langEn) {
      langEn.addEventListener("click", async function (e) {
        e.preventDefault();
        await switchLanguage(enHrefBase, "en");
      });
    }
    
    if (langRu) {
      langRu.addEventListener("click", async function (e) {
        e.preventDefault();
        await switchLanguage(ruHrefBase, "ru");
      });
    }


  });
