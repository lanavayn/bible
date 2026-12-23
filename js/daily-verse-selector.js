(function exposeDailyVerseSelector(root) {
  const TORONTO_TIME_ZONE = "America/Toronto";
  function getTorontoParts(date = new Date()) {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: TORONTO_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });

    return Object.fromEntries(
      formatter.formatToParts(date)
        .filter(part => part.type !== "literal")
        .map(part => [part.type, part.value])
    );
  }

  function getTorontoDateKey(date = new Date()) {
    const parts = getTorontoParts(date);
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function dateKeyToUtc(dateKey) {
    const [year, month, day] = String(dateKey).split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  }

  function addDaysToDateKey(dateKey, days) {
    return new Date(dateKeyToUtc(dateKey) + Number(days) * 86400000)
      .toISOString()
      .slice(0, 10);
  }

  function getGregorianEasterDateKey(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = (h + l - 7 * m + 114) % 31 + 1;

    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  function getEasterDateKey(dateKey) {
    const year = Number(String(dateKey).slice(0, 4));
    const easterThisYear = getGregorianEasterDateKey(year);
    const easterLastYear = getGregorianEasterDateKey(year - 1);

    return dateKey >= easterThisYear ? easterThisYear : easterLastYear;
  }

  function getDayNumberFromEaster(date = new Date()) {
    const dateKey = typeof date === "string" ? date : getTorontoDateKey(date);
    const easterDateKey = getEasterDateKey(dateKey);
    if (!easterDateKey) return null;
    return Math.floor((dateKeyToUtc(dateKey) - dateKeyToUtc(easterDateKey)) / 86400000) + 1;
  }

  function isEasterDate(dateKey) {
    return getEasterDateKey(dateKey) === dateKey;
  }

  function getReservedContentId(slotId, dateKey, rotationConfig) {
    const assignment = rotationConfig?.reserved?.[slotId];
    const contentId = Number(assignment?.verseId ?? assignment?.questionId);
    const activeFrom = assignment?.activeFrom;

    if (!Number.isInteger(contentId) || contentId <= 0) return null;
    if (activeFrom && dateKey < activeFrom) return null;
    return contentId;
  }

  function getEasterSequenceContinuationIndex(slots, currentIndex, easterContentId) {
    const easterId = Number(easterContentId);
    if (easterContentId == null || !Number.isInteger(easterId) || !slots.length) return null;

    const candidates = [];
    for (let startIndex = 0; startIndex < slots.length; startIndex += 1) {
      if (slots[startIndex] !== easterId) continue;
      let sequenceLength = 1;
      while (sequenceLength < slots.length
        && slots[(startIndex + sequenceLength) % slots.length] === easterId + sequenceLength) {
        sequenceLength += 1;
      }
      if (sequenceLength < 2) continue;

      const distance = (currentIndex - startIndex + slots.length) % slots.length;
      if (distance <= sequenceLength) candidates.push({ startIndex, distance, sequenceLength });
    }

    candidates.sort((a, b) => a.distance - b.distance || b.sequenceLength - a.sequenceLength);
    return candidates.length ? (candidates[0].startIndex + 1) % slots.length : null;
  }

  function validateRotationConfig(rotationConfig) {
    const slots = Array.isArray(rotationConfig?.slots) ? rotationConfig.slots : [];
    const reserved = rotationConfig?.reserved && typeof rotationConfig.reserved === "object"
      ? rotationConfig.reserved
      : {};
    const dateOverrides = rotationConfig?.dateOverrides && typeof rotationConfig.dateOverrides === "object"
      ? rotationConfig.dateOverrides
      : {};
    const contentIds = slots.filter(slot => Number.isInteger(slot));
    const reservedSlots = slots.filter(slot => typeof slot === "string");
    const duplicateContentIds = contentIds.filter((id, index) => contentIds.indexOf(id) !== index);
    const invalidReservedSlots = reservedSlots.filter(slot => !Object.hasOwn(reserved, slot));
    const invalidDateOverrides = Object.entries(dateOverrides)
      .filter(([dateKey, contentId]) => !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)
        || !Number.isInteger(contentId)
        || contentId <= 0);

    return {
      valid: Boolean(rotationConfig?.rotationStartDate)
        && slots.length > 0
        && !invalidReservedSlots.length
        && !invalidDateOverrides.length,
      positionCount: slots.length,
      contentCount: contentIds.length,
      verseCount: contentIds.length,
      reservedCount: reservedSlots.length,
      duplicateContentIds: [...new Set(duplicateContentIds)],
      duplicateVerseIds: [...new Set(duplicateContentIds)],
      invalidReservedSlots,
      invalidDateOverrides
    };
  }

  function validateDailyRotationConfig(rotationConfig) {
    const slots = Array.isArray(rotationConfig?.slots) ? rotationConfig.slots : [];
    const insertions = rotationConfig?.insertions && typeof rotationConfig.insertions === "object"
      ? rotationConfig.insertions
      : {};
    const annualInsertions = rotationConfig?.annualInsertions && typeof rotationConfig.annualInsertions === "object"
      ? rotationConfig.annualInsertions
      : {};
    const invalidSlots = slots
      .map((contentId, index) => ({ contentId, index }))
      .filter(({ contentId }) => !Number.isInteger(contentId) || contentId <= 0);
    const invalidInsertions = Object.entries(insertions)
      .filter(([dateKey, contentId]) => !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)
        || !Number.isInteger(contentId)
        || contentId <= 0);
    const invalidAnnualInsertions = Object.entries(annualInsertions)
      .filter(([monthDay, contentId]) => {
        if (!/^\d{2}-\d{2}$/.test(monthDay) || !Number.isInteger(contentId) || contentId <= 0) return true;
        const [month, day] = monthDay.split("-").map(Number);
        const check = new Date(Date.UTC(2000, month - 1, day));
        return check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day;
      });
    const easterStartDate = String(rotationConfig?.easterStartDate || "");
    const easterEndDate = String(rotationConfig?.easterEndDate || "");
    const easterVerseId = Number(rotationConfig?.easterVerseId);

    return {
      valid: Boolean(rotationConfig?.rotationStartDate)
        && slots.length > 0
        && !invalidSlots.length
        && !invalidInsertions.length
        && !invalidAnnualInsertions.length
        && /^\d{4}-\d{2}-\d{2}$/.test(easterStartDate)
        && /^\d{4}-\d{2}-\d{2}$/.test(easterEndDate)
        && Number.isInteger(easterVerseId)
        && easterVerseId > 0
        && dateKeyToUtc(easterEndDate) >= dateKeyToUtc(easterStartDate),
      positionCount: slots.length,
      insertions,
      annualInsertions,
      invalidSlots,
      invalidInsertions,
      invalidAnnualInsertions
    };
  }

  function getDailyEasterDayNumber(dateKey, rotationConfig) {
    const dateYear = Number(dateKey.slice(0, 4));
    const configuredYear = Number(String(rotationConfig.easterStartDate).slice(0, 4));
    const startDate = dateYear === configuredYear
      ? rotationConfig.easterStartDate
      : getGregorianEasterDateKey(dateYear);
    const sequenceLength = Math.floor(
      (dateKeyToUtc(rotationConfig.easterEndDate) - dateKeyToUtc(rotationConfig.easterStartDate)) / 86400000
    ) + 1;
    const endDate = dateYear === configuredYear
      ? rotationConfig.easterEndDate
      : addDaysToDateKey(startDate, sequenceLength - 1);

    if (dateKey < startDate || dateKey > endDate) return null;
    return Math.floor((dateKeyToUtc(dateKey) - dateKeyToUtc(startDate)) / 86400000) + 1;
  }

  function getDailyRotationSelection(dateKey, rotationConfig) {
    const validation = validateDailyRotationConfig(rotationConfig);
    if (!validation.valid) {
      return {
        dateKey,
        contentId: null,
        source: "rotation",
        skipReason: "rotation-config-invalid",
        validation
      };
    }

    const slots = rotationConfig.slots;
    let ordinarySlotIndex = 0;

    for (let cursorDateKey = rotationConfig.rotationStartDate; cursorDateKey <= dateKey; cursorDateKey = addDaysToDateKey(cursorDateKey, 1)) {
      const easterDayNumber = getDailyEasterDayNumber(cursorDateKey, rotationConfig);
      if (easterDayNumber !== null) {
        if (cursorDateKey === dateKey) {
          return {
            dateKey,
            contentId: Number(rotationConfig.easterVerseId) + easterDayNumber - 1,
            source: "easter",
            slotId: null,
            rotationSlotIndex: null,
            skipReason: null
          };
        }
        continue;
      }

      const insertedContentId = validation.insertions[cursorDateKey];
      if (Number.isInteger(insertedContentId) && insertedContentId > 0) {
        if (cursorDateKey === dateKey) {
          return {
            dateKey,
            contentId: insertedContentId,
            source: "insertion",
            slotId: null,
            rotationSlotIndex: ordinarySlotIndex,
            skipReason: null
          };
        }
        continue;
      }

      const annualContentId = validation.annualInsertions[cursorDateKey.slice(5)];
      if (Number.isInteger(annualContentId) && annualContentId > 0) {
        if (cursorDateKey === dateKey) {
          return {
            dateKey,
            contentId: annualContentId,
            source: "annual-insertion",
            slotId: null,
            rotationSlotIndex: ordinarySlotIndex,
            skipReason: null
          };
        }
        continue;
      }

      const contentId = slots[ordinarySlotIndex % slots.length];
      if (cursorDateKey === dateKey) {
        return {
          dateKey,
          contentId,
          source: "rotation",
          slotId: null,
          rotationSlotIndex: ordinarySlotIndex % slots.length,
          skipReason: null
        };
      }
      ordinarySlotIndex += 1;
    }

    return {
      dateKey,
      contentId: null,
      source: "rotation",
      skipReason: "rotation-date-before-start"
    };
  }

  function validateQuestionRotationConfig(rotationConfig) {
    const slots = Array.isArray(rotationConfig?.slots) ? rotationConfig.slots : [];
    const history = rotationConfig?.history && typeof rotationConfig.history === "object"
      ? rotationConfig.history
      : {};
    const invalidSlots = slots
      .map((questionId, index) => ({ questionId, index }))
      .filter(({ questionId }) => !Number.isInteger(questionId) || questionId <= 0);
    const duplicateQuestionIds = slots.filter((questionId, index) => slots.indexOf(questionId) !== index);
    const invalidHistory = Object.entries(history)
      .filter(([dateKey, questionId]) => !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)
        || !Number.isInteger(questionId)
        || questionId <= 0);

    return {
      valid: Boolean(rotationConfig?.rotationStartDate)
        && slots.length > 0
        && !invalidSlots.length
        && !duplicateQuestionIds.length
        && !invalidHistory.length,
      positionCount: slots.length,
      invalidSlots,
      duplicateQuestionIds: [...new Set(duplicateQuestionIds)],
      invalidHistory
    };
  }

  function getRotationSelection(dateKey, rotationConfig, { skipEaster = false, easterContentId = null } = {}) {
    const validation = validateRotationConfig(rotationConfig);
    if (!validation.valid) {
      return {
        dateKey,
        contentId: null,
        source: "rotation",
        skipReason: "rotation-config-invalid",
        validation
      };
    }

    let slotIndex = 0;
    let cursorDateKey = rotationConfig.rotationStartDate;
    const slots = rotationConfig.slots;

    while (cursorDateKey <= dateKey) {
      if (skipEaster && isEasterDate(cursorDateKey)) {
        if (cursorDateKey === dateKey) {
          return {
            dateKey,
            contentId: Number(easterContentId),
            source: "easter",
            slotId: null,
            rotationSlotIndex: null,
            skipReason: null
          };
        }

        const sequenceContinuation = getEasterSequenceContinuationIndex(slots, slotIndex, easterContentId);
        if (sequenceContinuation !== null) {
          slotIndex = sequenceContinuation;
        } else {
          const easterSlot = slots[slotIndex];
          const scheduledContentId = Number.isInteger(easterSlot)
            ? easterSlot
            : getReservedContentId(easterSlot, cursorDateKey, rotationConfig);
          if (scheduledContentId === Number(easterContentId)) {
            slotIndex = (slotIndex + 1) % slots.length;
          }
        }

        cursorDateKey = addDaysToDateKey(cursorDateKey, 1);
        continue;
      }

      let selectedContentId = null;
      let selectedSlotId = null;
      let selectedSlotIndex = null;

      for (let attempts = 0; attempts < slots.length; attempts += 1) {
        const slot = slots[slotIndex];
        const currentSlotIndex = slotIndex;
        slotIndex = (slotIndex + 1) % slots.length;

        const contentId = Number.isInteger(slot)
          ? slot
          : getReservedContentId(slot, cursorDateKey, rotationConfig);

        if (contentId) {
          selectedContentId = contentId;
          selectedSlotId = typeof slot === "string" ? slot : null;
          selectedSlotIndex = currentSlotIndex;
          break;
        }
      }

      if (!selectedContentId) {
        return {
          dateKey,
          contentId: null,
          source: "rotation",
          skipReason: "rotation-no-selectable-verse",
          validation
        };
      }

      if (cursorDateKey === dateKey) {
        const dateOverride = Number(rotationConfig.dateOverrides?.[cursorDateKey]);
        if (Number.isInteger(dateOverride) && dateOverride > 0) {
          return {
            dateKey,
            contentId: dateOverride,
            source: "rotation",
            slotId: null,
            rotationSlotIndex: selectedSlotIndex,
            skipReason: null
          };
        }

        return {
          dateKey,
          contentId: selectedContentId,
          source: "rotation",
          slotId: selectedSlotId,
          rotationSlotIndex: selectedSlotIndex,
          skipReason: null
        };
      }

      cursorDateKey = addDaysToDateKey(cursorDateKey, 1);
    }

    return {
      dateKey,
      contentId: null,
      source: "rotation",
      skipReason: "rotation-date-before-start"
    };
  }

  function selectDailyVerse({ date = new Date(), rotationConfig } = {}) {
    const dateKey = typeof date === "string" ? date : getTorontoDateKey(date);
    const legacyDayNumber = getDayNumberFromEaster(dateKey);

    if (!rotationConfig?.rotationStartDate || dateKey < rotationConfig.rotationStartDate) {
      return {
        dateKey,
        contentId: legacyDayNumber,
        verseId: legacyDayNumber,
        legacyDayNumber,
        source: isEasterDate(dateKey) ? "easter" : "legacy",
        slotId: null,
        rotationSlotIndex: null,
        skipReason: legacyDayNumber ? null : "easter-date-unavailable"
      };
    }

    const selection = Object.hasOwn(rotationConfig, "insertions")
      ? getDailyRotationSelection(dateKey, rotationConfig)
      : getRotationSelection(dateKey, rotationConfig, {
          skipEaster: true,
          easterContentId: rotationConfig.easterVerseId
        });
    return {
      ...selection,
      verseId: selection.contentId,
      legacyDayNumber
    };
  }

  function selectQuestionRotation({ date = new Date(), rotationConfig } = {}) {
    const dateKey = typeof date === "string" ? date : getTorontoDateKey(date);
    const validation = validateQuestionRotationConfig(rotationConfig);
    if (!validation.valid) {
      return { dateKey, contentId: null, questionId: null, source: "rotation", skipReason: "rotation-config-invalid", validation };
    }

    const historicalQuestionId = rotationConfig.history?.[dateKey];
    if (Number.isInteger(historicalQuestionId)) {
      return { dateKey, contentId: historicalQuestionId, questionId: historicalQuestionId, source: "history", rotationSlotIndex: null, skipReason: null };
    }
    if (dateKey < rotationConfig.rotationStartDate) {
      return { dateKey, contentId: null, questionId: null, source: "rotation", skipReason: "rotation-date-before-start", validation };
    }

    const elapsedDays = Math.floor((dateKeyToUtc(dateKey) - dateKeyToUtc(rotationConfig.rotationStartDate)) / 86400000);
    const rotationSlotIndex = elapsedDays % rotationConfig.slots.length;
    const contentId = rotationConfig.slots[rotationSlotIndex];
    return { dateKey, contentId, questionId: contentId, source: "rotation", slotId: null, rotationSlotIndex, skipReason: null };
  }

  function addQuestionToRotation({ questionId, effectiveDate, rotationConfig } = {}) {
    const validation = validateQuestionRotationConfig(rotationConfig);
    if (!validation.valid
      || !Number.isInteger(questionId)
      || questionId <= 0
      || rotationConfig.slots.includes(questionId)
      || !/^\d{4}-\d{2}-\d{2}$/.test(String(effectiveDate || ""))
      || effectiveDate < rotationConfig.rotationStartDate) {
      return { valid: false, reason: "question-rotation-config-invalid" };
    }

    const history = { ...(rotationConfig.history || {}) };
    for (let dateKey = rotationConfig.rotationStartDate; dateKey < effectiveDate; dateKey = addDaysToDateKey(dateKey, 1)) {
      if (!Number.isInteger(history[dateKey])) {
        const priorSelection = selectQuestionRotation({ date: dateKey, rotationConfig });
        if (!Number.isInteger(priorSelection.questionId)) {
          return { valid: false, reason: "question-history-unavailable", dateKey };
        }
        history[dateKey] = priorSelection.questionId;
      }
    }

    const elapsedDays = Math.floor(
      (dateKeyToUtc(effectiveDate) - dateKeyToUtc(rotationConfig.rotationStartDate)) / 86400000
    );
    const completedCycles = Math.floor(elapsedDays / rotationConfig.slots.length);
    const currentCycleStartOffset = completedCycles * rotationConfig.slots.length;
    const currentCycleStartDate = addDaysToDateKey(rotationConfig.rotationStartDate, currentCycleStartOffset);
    const nextSlotIndex = elapsedDays - currentCycleStartOffset;
    const updatedQueue = [...rotationConfig.slots];
    updatedQueue.splice(nextSlotIndex, 0, questionId);

    return {
      valid: true,
      rotationConfig: {
        ...rotationConfig,
        rotationStartDate: currentCycleStartDate,
        history,
        slots: updatedQueue
      }
    };
  }

  const api = {
    TORONTO_TIME_ZONE,
    addDaysToDateKey,
    getGregorianEasterDateKey,
    getDayNumberFromEaster,
    getTorontoDateKey,
    getTorontoParts,
    isEasterDate,
    selectDailyVerse,
    selectQuestionRotation,
    addQuestionToRotation,
    validateDailyRotationConfig,
    validateQuestionRotationConfig,
    validateRotationConfig
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  root.DailyVerseSelector = api;
})(globalThis);
