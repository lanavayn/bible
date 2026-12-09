const PASSAGE_SELECTOR = "[data-expandable-passage]";
const CONTENT_SELECTOR = ".expandable-passage__content";
const TOGGLE_SELECTOR = ".expandable-passage__toggle";
const FOCUSABLE_SELECTOR = "a[href], button, input, select, textarea, [tabindex]";
const passageStates = new WeakMap();

export function getExpandablePassageLabels(language, expanded) {
  const ru = String(language || "").toLowerCase().startsWith("ru");
  return {
    text: expanded
      ? (ru ? "Свернуть" : "Show less")
      : (ru ? "Полностью" : "Full text"),
    chevron: expanded ? "⌃" : "⌄"
  };
}

export function hasPassageOverflow(fullHeight, previewHeight) {
  return Number(fullHeight) > Number(previewHeight) + 1;
}

export function renderExpandablePassage(contentHtml, language, id, className = "") {
  const safeId = String(id || "passage")
    .replace(/[^a-zA-Z0-9_-]/g, "-");
  const contentId = `${safeId}-content`;
  const labels = getExpandablePassageLabels(language, false);

  return `
    <span class="expandable-passage ${className}" data-expandable-passage data-user-expanded="false">
      <span class="expandable-passage__content" id="${contentId}">${contentHtml}</span>
      <button
        class="expandable-passage__toggle"
        type="button"
        aria-expanded="false"
        aria-controls="${contentId}"
        hidden
      ><span class="expandable-passage__toggle-label">${labels.text}</span><span class="expandable-passage__chevron" aria-hidden="true">${labels.chevron}</span></button>
    </span>
  `;
}

export function setExpandablePassageState(passage, expanded, language) {
  passage.dataset.userExpanded = String(expanded);
  passage.classList.toggle("is-expanded", expanded);
  updateToggleState(passage, language);
}

function isVisuallyExpanded(passage) {
  return passage.classList.contains("is-expanded") || passage.classList.contains("is-help-expanded");
}

function updateToggleState(passage, language) {
  const toggle = passage.querySelector(TOGGLE_SELECTOR);
  const expanded = isVisuallyExpanded(passage);
  const labels = getExpandablePassageLabels(language, expanded);
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.querySelector(".expandable-passage__toggle-label").textContent = labels.text;
  toggle.querySelector(".expandable-passage__chevron").textContent = labels.chevron;
}

function setTemporaryHelpExpansion(passage, expanded, language) {
  passage.classList.toggle("is-help-expanded", expanded);
  updateToggleState(passage, language);
}

function closePassageHelpPopups(passage, toggle) {
  const openPopups = [...passage.querySelectorAll(".footer-help-inline:not([hidden])")];
  const activeElement = document.activeElement;
  const focusWasInPopup = openPopups.some(popup => popup.contains(activeElement));

  openPopups.forEach(popup => {
    popup.setAttribute("hidden", "");
    popup.previousElementSibling?.setAttribute("aria-expanded", "false");
  });

  if (focusWasInPopup) toggle.focus();
}

function syncFocusableContent(content, passage, state) {
  const contentBottom = content.getBoundingClientRect().bottom;
  const expanded = isVisuallyExpanded(passage);

  content.querySelectorAll(FOCUSABLE_SELECTOR).forEach(element => {
    if (expanded || element.getBoundingClientRect().top < contentBottom - 1) {
      if (!state.tabIndexes.has(element)) return;
      const original = state.tabIndexes.get(element);
      if (original === null) element.removeAttribute("tabindex");
      else element.setAttribute("tabindex", original);
      state.tabIndexes.delete(element);
      return;
    }

    if (!state.tabIndexes.has(element)) {
      state.tabIndexes.set(element, element.getAttribute("tabindex"));
    }
    element.setAttribute("tabindex", "-1");
  });
}

function collapsePassagesWithoutOpenHelp(root, language) {
  root.querySelectorAll(PASSAGE_SELECTOR).forEach(passage => {
    if (!passage.classList.contains("is-help-expanded")) return;
    if (passage.querySelector(".footer-help-inline:not([hidden])")) return;

    setTemporaryHelpExpansion(passage, false, language);
    const state = passageStates.get(passage);
    if (state) syncFocusableContent(passage.querySelector(CONTENT_SELECTOR), passage, state);
  });
}

function measurePassage(passage, language) {
  const content = passage.querySelector(CONTENT_SELECTOR);
  const toggle = passage.querySelector(TOGGLE_SELECTOR);
  const wasExpanded = passage.classList.contains("is-expanded");
  const wasHelpExpanded = passage.classList.contains("is-help-expanded");

  passage.classList.remove("is-expanded");
  passage.classList.remove("is-help-expanded");
  passage.classList.add("is-measuring-passage");
  const previewHeight = content.getBoundingClientRect().height;
  passage.classList.add("is-measuring-natural");
  const fullHeight = content.getBoundingClientRect().height;
  passage.classList.remove("is-measuring-natural");
  passage.classList.remove("is-measuring-passage");
  if (wasExpanded) passage.classList.add("is-expanded");
  if (wasHelpExpanded) passage.classList.add("is-help-expanded");

  const hasOverflow = hasPassageOverflow(fullHeight, previewHeight);
  toggle.hidden = !hasOverflow;
  updateToggleState(passage, language);

  const state = passageStates.get(passage);
  if (state) syncFocusableContent(content, passage, state);
}

function scheduleMeasurements(root, language) {
  const state = passageStates.get(root);
  if (!state || state.scheduled) return;
  state.scheduled = true;
  const schedule = globalThis.requestAnimationFrame || (callback => setTimeout(callback, 0));
  schedule(() => {
    state.scheduled = false;
    root.querySelectorAll(PASSAGE_SELECTOR).forEach(passage => measurePassage(passage, language));
  });
}

export function initExpandablePassages(root, language) {
  if (!root) return;

  const previousState = passageStates.get(root);
  previousState?.observer?.disconnect();
  previousState?.popoverObserver?.disconnect();
  previousState?.languageObserver?.disconnect();
  const state = { observer: null, scheduled: false, tabIndexes: new WeakMap() };
  passageStates.set(root, state);

  root.querySelectorAll(PASSAGE_SELECTOR).forEach(passage => {
    passage.dataset.userExpanded ??= "false";
    passageStates.set(passage, state);
    const content = passage.querySelector(CONTENT_SELECTOR);
    measurePassage(passage, language);
    if (typeof ResizeObserver === "function") {
      state.observer ||= new ResizeObserver(() => scheduleMeasurements(root, language));
      state.observer.observe(content);
    }
    if (typeof MutationObserver === "function") {
      state.popoverObserver ||= new MutationObserver(() => {
        collapsePassagesWithoutOpenHelp(root, document.documentElement.lang);
      });
      state.popoverObserver.observe(content, {
        attributes: true,
        attributeFilter: ["hidden"],
        subtree: true
      });
    }
  });

  if (!root.dataset.expandablePassagesBound) {
    root.dataset.expandablePassagesBound = "true";
    root.addEventListener("click", event => {
      const toggle = event.target.closest(TOGGLE_SELECTOR);
      if (toggle && root.contains(toggle)) {
        const passage = toggle.closest(PASSAGE_SELECTOR);
        const userExpanded = passage.dataset.userExpanded === "true";
        const temporaryOnlyExpansion = passage.classList.contains("is-help-expanded") && !userExpanded;
        const expanded = temporaryOnlyExpansion ? false : !userExpanded;
        if (!expanded) {
          closePassageHelpPopups(passage, toggle);
          setTemporaryHelpExpansion(passage, false, document.documentElement.lang);
        }
        setExpandablePassageState(passage, expanded, document.documentElement.lang);
        const currentState = passageStates.get(passage);
        if (currentState) {
          syncFocusableContent(passage.querySelector(CONTENT_SELECTOR), passage, currentState);
        }
        return;
      }

      const helpButton = event.target.closest(".footer-help-btn");
      const helpInline = helpButton?.nextElementSibling;
      const passage = helpButton?.closest(PASSAGE_SELECTOR);
      if (passage && helpInline && !helpInline.hasAttribute("hidden")) {
        setTemporaryHelpExpansion(passage, true, document.documentElement.lang);
        const currentState = passageStates.get(passage);
        if (currentState) syncFocusableContent(passage.querySelector(CONTENT_SELECTOR), passage, currentState);
      }
      collapsePassagesWithoutOpenHelp(root, document.documentElement.lang);
    });

    window.addEventListener("resize", () => scheduleMeasurements(root, document.documentElement.lang));
    window.addEventListener("orientationchange", () => scheduleMeasurements(root, document.documentElement.lang));
    document.fonts?.addEventListener?.("loadingdone", () => scheduleMeasurements(root, document.documentElement.lang));
  }

  document.fonts?.ready?.then(() => scheduleMeasurements(root, language));
  if (typeof MutationObserver === "function" && document.documentElement) {
    state.languageObserver = new MutationObserver(() => {
      scheduleMeasurements(root, document.documentElement.lang);
    });
    state.languageObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["lang"]
    });
  }
}
