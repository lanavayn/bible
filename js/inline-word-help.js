import { isOldTestamentBook } from "./bibleLinks.js";

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function createHelpHtml(definition, classes) {
  return `<button class="footer-help-btn ${classes.button}" type="button" aria-expanded="false" aria-label="${escapeHtml(definition.label)}">i</button><span class="footer-help-inline ${classes.inline}" hidden><span class="footer-help-box ${classes.box}"><button class="footer-help-close ${classes.close}" type="button" aria-label="${escapeHtml(definition.closeLabel)}">×</button>${escapeHtml(definition.text)}</span></span>`;
}

function findDefinitionMatches(text, definitions, options = {}) {
  const shownDefinitions = options.shownDefinitions ?? null;
  const matches = [];

  definitions.forEach((definition, order) => {
    if (shownDefinitions?.has(definition)) {
      return;
    }

    const source = definition.pattern;
    const flags = source.flags.includes("g") ? source.flags : `${source.flags}g`;
    const pattern = new RegExp(source.source, flags);
    let definitionMatchCount = 0;
    let match;

    while ((match = pattern.exec(text)) !== null) {
      const before = match[1] || "";
      const word = match[2] || match[1] || match[0];
      const start = match.index + (match[2] ? before.length : 0);
      const end = start + word.length;
      const isWordCharacter = character => character != null && /[A-Za-zА-Яа-яЁё0-9_]/.test(character);

      if (isWordCharacter(text[start - 1]) || isWordCharacter(text[end])) {
        if (match[0] === "") pattern.lastIndex += 1;
        continue;
      }

      matches.push({ start, end, definition, order });
      definitionMatchCount += 1;

      if (match[0] === "") pattern.lastIndex += 1;
      if (definition.maxMatches && definitionMatchCount >= definition.maxMatches) break;
      if (!source.flags.includes("g")) break;
    }
  });

  const selected = [];
  let lastEnd = -1;

  matches
    .sort((a, b) => a.start - b.start || a.order - b.order)
    .forEach((match) => {
      if (match.start < lastEnd) return;
      if (shownDefinitions?.has(match.definition)) return;
      selected.push(match);
      lastEnd = match.end;
      shownDefinitions?.add(match.definition);
    });

  return selected;
}

function insertHelpButtons(text, definitions, classes, options = {}) {
  const matches = findDefinitionMatches(text, definitions, options);
  let result = text;

  [...matches].reverse().forEach(({ end, definition }) => {
    result = `${result.slice(0, end)}${createHelpHtml(definition, classes)}${result.slice(end)}`;
  });

  return result;
}

function isVerseReference(verseRef, book, chapter, verse) {
  return String(verseRef?.book || "").toLowerCase() === String(book).toLowerCase()
    && Number(verseRef?.chapter) === chapter
    && String(verseRef?.verse) === String(verse);
}

function getVerseSpecificDefinitions(lang, verseRef) {
  if (isVerseReference(verseRef, "isaiah", 7, "14")) {
    return lang === "ru"
      ? [
          {
            label: "Подробнее об имени «Еммануил»",
            closeLabel: "Закрыть",
            text: "Еммануил — «с нами Бог». Это имя указывает на Иисуса Христа (Матфея 1:23).",
            pattern: /(^|[^А-Яа-яЁё])(Еммануил)(?=$|[^А-Яа-яЁё])/i
          }
        ]
      : [
          {
            label: "More about the name “Immanuel”",
            closeLabel: "Close",
            text: "Immanuel means “God with us.” This name points to Jesus Christ (Matthew 1:23).",
            pattern: /\b(Immanuel)\b/i
          }
        ];
  }

  if (isVerseReference(verseRef, "isaiah", 9, "6")) {
    return lang === "ru"
      ? [
          {
            label: "Подробнее о выражении «владычество на раменах Его»",
            closeLabel: "Закрыть",
            text: "«Владычество на раменах Его» означает, что Христу принадлежит власть. «Рамена» — плечи.",
            pattern: /(^|[^А-Яа-яЁё])(владычество\s+на\s+раменах\s+Его)(?=$|[^А-Яа-яЁё])/i
          }
        ]
      : [];
  }

  if (isVerseReference(verseRef, "Matthew", 11, "29")) {
    return lang === "ru"
      ? [
          {
            label: "Подробнее о выражении «иго Мое»",
            closeLabel: "Закрыть",
            text: "«Иго Мое» у Иисуса означает следовать Его учению и доверять Его руководству.",
            pattern: /(^|[^А-Яа-яЁё])(иго\s+Мое)(?=$|[^А-Яа-яЁё])/i
          }
        ]
      : [
          {
            label: "More about the phrase “my yoke”",
            closeLabel: "Close",
            text: "“My yoke” refers to following Jesus’ teaching and trusting His guidance.",
            pattern: /\b(my\s+yoke)\b/i
          }
        ];
  }

  if (isVerseReference(verseRef, "Romans", 8, "25")) {
    if (lang !== "ru") {
      return [];
    }

    return [
      {
        label: "Подробнее о стихе Римлянам 8:25",
        closeLabel: "Закрыть",
        text: "Вера помогает терпеливо ждать исполнения Божьих обещаний.",
        pattern: /(^|[^А-Яа-яЁё])(чего не видим, тогда ожидаем в терпении\.)(?=$|[^А-Яа-яЁё])/gi
      }
    ];
  }

  if (isVerseReference(verseRef, "deuteronomy", 11, "18-19")) {
    if (lang === "ru") {
      return [];
    }

    return [
      {
        label: "More about the phrase “these my words”",
        closeLabel: "Close",
        text: "“These my words” refers to God’s instructions in the preceding verses: to love the Lord, serve Him with all your heart, and not turn to other gods (Deuteronomy 11:1, 13–17).",
        pattern: /\b(these\s+my\s+words)\b/i
      }
    ];
  }

  if (isVerseReference(verseRef, "proverbs", 3, "1")) {
    return lang === "ru"
      ? [
          {
            label: "Подробнее о выражении „заповеди мои“",
            closeLabel: "Закрыть",
            text: "«Заповеди мои» — это наставления о том, как жить мудро, доверять Господу и следовать Его путям (Притчи 3:1–7).",
            pattern: /(^|[^А-Яа-яЁё])(заповеди\s+мои)(?=$|[^А-Яа-яЁё])/i
          }
        ]
      : [
          {
            label: "More about the phrase ‘my commandments’",
            closeLabel: "Close",
            text: "“My commandments” refers to instructions on living wisely, trusting the Lord, and following His ways (Proverbs 3:1–7).",
            pattern: /\b(my\s+commandments)\b/i
          }
        ];
  }

  if (isVerseReference(verseRef, "proverbs", 7, "1-3")) {
    return lang === "ru"
      ? [
          {
            label: "Подробнее о выражении «заповеди мои»",
            closeLabel: "Закрыть",
            text: "„Заповеди мои“ — это наставления о том, как хранить верность и противостоять искушениям (Притчи 7:5–27).",
            pattern: /(^|[^А-Яа-яЁё])(заповеди\s+мои)(?=$|[^А-Яа-яЁё])/i
          }
        ]
      : [
          {
            label: "More about the phrase “my commandments”",
            closeLabel: "Close",
            text: "“My commandments” refers to instructions on how to remain faithful and resist temptation (Proverbs 7:5–27).",
            pattern: /\b(my\s+commandments)\b/i
          }
        ];
  }

  if (isVerseReference(verseRef, "proverbs", 21, "20")) {
    if (lang !== "ru") {
      return [];
    }

    return [
      {
        label: "Подробнее о слове «тук»",
        closeLabel: "Закрыть",
        text: "Изобилие и полное удовлетворение от Божьих благословений.",
        pattern: /(^|[^А-Яа-яЁё])(туком|тук)(?=$|[^А-Яа-яЁё])/i
      },
      {
        label: "Подробнее о слове «Вожделенное»",
        closeLabel: "Закрыть",
        text: "Cтарое слово, означающее „очень желанное, ценное“.",
        pattern: /(^|[^А-Яа-яЁё])(Вожделенное)(?=$|[^А-Яа-яЁё])/i
      }
    ];
  }

  if (isVerseReference(verseRef, "proverbs", 27, "23-24")) {
    return lang === "ru"
      ? [
          {
            label: "Подробнее о вопросе в Притчах 27:24",
            closeLabel: "Закрыть",
            text: "Вопрос подразумевает ответ „нет“: богатство не вечно, а царская власть не обязательно сохранится в одном роду.",
            pattern: /(^|[^А-Яа-яЁё])(да и власть разве из рода в род\?)(?=$|[^А-Яа-яЁё])/i
          }
        ]
      : [
          {
            label: "More about the question in Proverbs 27:24",
            closeLabel: "Close",
            text: "The question expects the answer ‘no’: wealth does not last forever, and royal authority is not guaranteed to remain in the same family.",
            pattern: /\b(nor does the crown endure to all generations\.)(?=$|[^A-Za-z])/i
          }
        ];
  }

  if (isVerseReference(verseRef, "luke", 12, "15")) {
    return lang === "ru"
      ? [
          {
            label: "Подробнее о слове «любостяжания»",
            closeLabel: "Закрыть",
            text: "Чрезмерное стремление к богатству и имуществу.",
            pattern: /(^|[^А-Яа-яЁё])(любостяжания)(?=$|[^А-Яа-яЁё])/i
          }
        ]
      : [
          {
            label: "More about covetousness",
            closeLabel: "Close",
            text: "A strong desire to have more money or possessions.",
            pattern: /\b(covetousness)\b/i
          }
        ];
  }

  if (!isVerseReference(verseRef, "Ephesians", 6, "18")) {
    return [];
  }

  if (lang === "ru") {
    return [
      {
        label: "Подробнее о слове «святых»",
        closeLabel: "Закрыть",
        text: "В Новом Завете так названы все верующие в Иисуса Христа, а не только особо почитаемые люди.",
        pattern: /(^|[^А-Яа-яЁё])(святых)(?=$|[^А-Яа-яЁё])/gi
      },
      {
        label: "Подробнее о слове «духом»",
        closeLabel: "Закрыть",
        text: "«Молиться духом» — значит молиться искренне, под руководством Святого Духа, доверяя Богу и ища Его воли.",
        pattern: /(^|[^А-Яа-яЁё])(духом)(?=$|[^А-Яа-яЁё])/gi
      }
    ];
  }

  return [
    {
      label: "More about saints",
      closeLabel: "Close",
      text: "In the New Testament, this refers to all believers in Jesus Christ, not only to specially honored individuals.",
      pattern: /\b(saints)\b/gi
    },
    {
      label: "More about praying in the Spirit",
      closeLabel: "Close",
      text: "“Praying in the Spirit” means praying sincerely, under the guidance of the Holy Spirit, trusting God and seeking His will.",
      pattern: /\b(in the Spirit)\b/gi
    }
  ];
}

const RU_COMMON_DEFINITIONS = [
  {
    label: "Подробнее о слове «тварь»",
    closeLabel: "Закрыть",
    text: "В Синодальном переводе означает «творение» или созданный Богом мир.",
    pattern: /(тварь|твари|тварью|тварей|тварею|творение)/i
  },
  {
    label: "Подробнее о слове «бремена»",
    closeLabel: "Закрыть",
    text: "Жизненные трудности, заботы и переживания, в которых мы можем поддерживать друг друга.",
    pattern: /(^|[^А-Яа-яЁё])(Бремена|бремена)/i
  },
  {
    label: "Подробнее о слове «внешние»",
    closeLabel: "Закрыть",
    text: "Люди, не принадлежащие к христианской общине.",
    pattern: /(^|[^А-Яа-яЁё])(внешние|внешних|внешним|внешними)(?![А-Яа-яЁё])/i
  },
  {
  label: "More about fearing the Lord",
  closeLabel: "Close",
  text: "To fear the Lord means to deeply respect Him, recognize His authority, and seek to live according to His will.",
  pattern: /\b(fear\s+Yahweh|fear\s+the\s+Lord)\b/gi
  },
  {
    label: "Подробнее о выражении «бояться Господа»",
    closeLabel: "Закрыть",
    text: "Бояться Господа — значит глубоко уважать Господа, признавать Его власть и стремиться жить по Его воле.",
    pattern: /(^|[^А-Яа-яЁё])(бояться\s+Господа)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «внутренние»",
    closeLabel: "Закрыть",
    text: "Члены христианской общины, исповедующие веру во Христа.",
    pattern: /(^|[^А-Яа-яЁё])(внутренние|внутренних|внутренним|внутренними)(?![А-Яа-яЁё])/i
  },
  {
    label: "Подробнее о слове «развращённый»",
    closeLabel: "Закрыть",
    text: "В данном контексте — человек, называющий себя верующим, но продолжающий жить во грехе без покаяния.",
    pattern: /(^|[^А-Яа-яЁё])(развращ[её]нный|развращ[её]нного|развращ[её]нному|развращ[её]нным)(?![А-Яа-яЁё])/i
  },
  {
    label: "Подробнее о слове «Устрояет»",
    closeLabel: "Закрыть",
    text: "Cтаринное слово: направляет, устраивает. Здесь: Бог направляет меня по верному пути.",
    pattern: /(^|[^А-Яа-яЁё])(Устрояет|устрояет)/i
  },
  {
    label: "Подробнее о слове «благодать»",
    closeLabel: "Закрыть",
    text: "Незаслуженная любовь, милость и помощь Бога, которые Он дарит человеку через Иисуса Христа.",
    pattern: /(^|[^А-Яа-яЁё])(благодать|благодати|благодатью)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «алчущие»",
    closeLabel: "Закрыть",
    text: "Сильно желающие, жаждущие. Здесь — стремящиеся к Божьей праведности.",
    pattern: /(^|[^А-Яа-яЁё])(алчущий|алчущая|алчущее|алчущие|алчущего|алчущей|алчущих|алчущему|алчущим|алчущую|алчущими)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «скитания»",
    closeLabel: "Закрыть",
    text: "Вынужденные странствия, переходы с места на место, часто сопровождающиеся трудностями и опасностями.",
    pattern: /(^|[^А-Яа-яЁё])(скитание|скитания|скитаний|скитанию|скитанием|скитании|скитаниям|скитаниями|скитаниях)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «немощны»",
    closeLabel: "Закрыть",
    text: "Духовно слабы, неспособны своими силами освободиться от греха и обрести спасение.",
    pattern: /(^|[^А-Яа-яЁё])(немощны|немощный|немощная|немощные|немощных|немощным|немощными)(?=$|[^А-Яа-яЁё])/gi
  }, 
  {
    label: "Подробнее о слове «дланях»",
    closeLabel: "Закрыть",
    text: "Ладонь — внутренняя сторона кисти руки.",
    pattern: /(^|[^А-Яа-яЁё])(длань|длани|дланью|дланей|дланям|дланями|дланях)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о выражении «страх Господень»",
    closeLabel: "Закрыть",
    text: "Благоговение перед Богом, уважение к Нему и желание жить по Его воле.",
    pattern: /страх(?:а|у|ом|е)?\s+Господ(?:ень|ня|ню|ним|нем)/i
  },
  {
    label: "Подробнее о выражении «познание Святого»",
    closeLabel: "Закрыть",
    text: "Познание Бога, Его характера и воли через Его Слово.",
    pattern: /познани(?:е|я|ю|ем|и)\s+Свят(?:аго|ого|ому|ым|ом)/i
  },
  {
    label: "Подробнее о слове «спасение»",
    closeLabel: "Закрыть",
    text: "Божье избавление человека от греха и смерти через Иисуса Христа.",
    pattern: /(^|[^А-Яа-яЁё])(спасение|спасения|спасению|спасением)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «благовестие",
    closeLabel: "Закрыть",
    text: "Евангелие, то есть Добрая Весть о спасении через Иисуса Христа.",
    pattern: /(^|[^А-Яа-яЁё])(благовестие|благовестия|благовестию|благовестием)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «Ветхий днями",
    closeLabel: "Закрыть",
    text: "Ветхий днями — библейское имя Бога, указывающее на Его вечность.",
    pattern: /(^|[^А-Яа-яЁё])(Ветхий днями)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «Белые одежды",
    closeLabel: "Закрыть",
    text: "Белые одежды — символ чистоты, праведности и принятия Богом.",
    pattern: /(^|[^А-Яа-яЁё])(Белые одежды|белые одежды|белые одежду|белые одеждыю|белые одеждым)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «Изглажу»",
    closeLabel: "Закрыть",
    text: "Стереть запись, удалить имя.",
    pattern: /(^|[^А-Яа-яЁё])(Изглажу|Изгладить|изглажу|изгладить)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «Нечестивые»",
    closeLabel: "Закрыть",
    text: "Люди, которые сознательно живут без Бога и отвергают Его путь.",
    pattern: /(^|[^А-Яа-яЁё])(Нечестивые|нечестивые|нечестивых)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «Побеждающий»",
    closeLabel: "Закрыть",
    text: "Человек, который остается верным Иисусу Христу до конца.",
    pattern: /(^|[^А-Яа-яЁё])(Побеждающий|побеждающий)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «Евангелие»",
    closeLabel: "Закрыть",
    text: "Весть о спасении, прощении и вечной жизни через Иисуса Христа.",
    pattern: /(^|[^А-Яа-яЁё])(Евангелие|Евангелия|Евангелию|Евангелием)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о фразе «приготовлю вам место»",
    closeLabel: "Закрыть",
    text: "Иисус обещает, что верующие смогут быть с Ним в вечности.",
    pattern: /(^|[^А-Яа-яЁё])(приготовлю вам место)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о фразе «гряду скоро»",
    closeLabel: "Закрыть",
    text: "Иисус обещает, что однажды обязательно вернётся.",
    pattern: /(^|[^А-Яа-яЁё])(гряду скоро)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о фразе «огнем испытываемого золота»",
    closeLabel: "Закрыть",
    text: "Подобно тому как золото очищают огнем, испытания очищают и укрепляют нашу веру. Они помогают проявиться тому, что действительно находится в нашем сердце",
    pattern: /(^|[^А-Яа-яЁё])(огнем испытываемого золота)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «ареопаг»",
    closeLabel: "Закрыть",
    text: "Место в древних Афинах, где собирался городской совет и обсуждались общественные, философские и религиозные вопросы.",
    pattern: /(^|[^А-Яа-яЁё])(ареопаг|ареопага|ареопаге|ареопагу|ареопагом)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «набожны»",
    closeLabel: "Закрыть",
    text: "Проявляют почтение к божествам и соблюдают религиозные обряды.",
    pattern: /(^|[^А-Яа-яЁё])(набожны|набожный|набожная|набожные|набожных)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «упование»",
    closeLabel: "Закрыть",
    text: "Надежда на Бога, основанная на доверии Ему, Его верности и обещаниям.",
    pattern: /(^|[^А-Яа-яЁё])(упование|упования|упованию|упованием|уповании)(?=$|[^А-Яа-яЁё])/gi
  },{
    label: "Подробнее о слове «закон»",
    closeLabel: "Закрыть",
    text: "В Библии «закон» может означать Божьи заповеди и наставления. Иисус показал их главную суть: любить Бога и ближнего (Матфея 22:37–40). Точный смысл зависит от контекста.",
    pattern: /(^|[^А-Яа-яЁё])(закон|закона|закону|законом|законе|законы|законов|законам|законами|законах)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о выражении «сии слова Мои»",
    closeLabel: "Закрыть",
    text: "сии слова Мои - это Божьи наставления из предыдущих стихов: любить Господа, служить Ему всем сердцем и не обращаться к другим богам (Второзаконие 11:1, 13–17).",
    pattern: /(^|[^А-Яа-яЁё])(сии\s+слова\s+мои)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о «краеугольном камне»",
    closeLabel: "Закрыть",
    text: "Краеугольный камень — это главный камень, который закладывали в основание здания. От него зависели правильное положение и прочность всей постройки. Библия называет Иисуса Христа краеугольным камнем, потому что на Нем основана христианская вера и Его Церковь.",
    pattern: /(^|[^А-Яа-яЁё])(краеугольным камнем|краеугольный камень)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о «начало быть»",
    closeLabel: "Закрыть",
    text: "Начало быть — появилось по воле Господа.",
    pattern: /(^|[^А-Яа-яЁё])(начало быть)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «сретение»",
    closeLabel: "Закрыть",
    text: "Встреча; здесь — встреча верующих с Господом.",
    pattern: /(^|[^А-Яа-яЁё])(сретение|сретения|сретению|сретением|сретении)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «подъять»",
    closeLabel: "Закрыть",
    text: "Поднять; возвысить.",
    pattern: /(^|[^А-Яа-яЁё])(подъять|подъял|подъяла|подъяли|подъемлю|подъемлет|подъемлют)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «венец»",
    closeLabel: "Закрыть",
    text: "Символ награды, которую Господь обещает тем, кто остаётся Ему верным.",
    pattern: /(^|[^А-Яа-яЁё])(венец|венца|венцу|венцом|венце|венцы|венцов|венцам|венцами|венцах)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «анафема»",
    closeLabel: "Закрыть",
    text: "Находящийся под Божьим осуждением; отлучённый от Бога.",
    pattern: /(^|[^А-Яа-яЁё])(анафема|анафемы|анафеме|анафему|анафемой)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «маран-афа»",
    closeLabel: "Закрыть",
    text: "«Господь грядёт» или «Приди, Господи!» — древняя молитва первых христиан.",
    pattern: /(^|[^А-Яа-яЁё])(маран-афа|маранафа)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «покаяние»",
    closeLabel: "Закрыть",
    text: "Обращение от греха к Богу с верой и желанием жить по Его воле.",
    pattern: /(^|[^А-Яа-яЁё])(покаяние|покаяния|покаянию|покаянием)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «праведность»",
    closeLabel: "Закрыть",
    text: "Правильные отношения с Богом и жизнь, угодная Ему.",
    pattern: /(^|[^А-Яа-яЁё])(праведность|праведности|праведностью)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «Низлагаемы»",
    closeLabel: "Закрыть",
    text: "Сбиты с ног, повержены, опрокинуты, переживают тяжёлое падение или поражение, но не уничтожены.",
    pattern: /(^|[^А-Яа-яЁё])(Низлагаемы|низлагаемы)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «Аминь»",
    closeLabel: "Закрыть",
    text: "Eврейское слово, означающее «Истинно», «Да будет так». В Библии оно подтверждает истинность сказанного и завершает молитву.",
    pattern: /(^|[^А-Яа-яЁё])(Аминь|аминь|аминью)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «освящение»",
    closeLabel: "Закрыть",
    text: "Божья работа, через которую человек становится ближе к Богу и учится жить свято.",
    pattern: /(^|[^А-Яа-яЁё])(освящение|освящения|освящению|освящением)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «завет»",
    closeLabel: "Закрыть",
    text: "Священное обещание и союз, который Бог устанавливает с людьми.",
    pattern: /(^|[^А-Яа-яЁё])(завет|завета|завету|заветом|завете)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «искушение»",
    closeLabel: "Закрыть",
    text: "Испытание или побуждение ко греху, во время которого человеку особенно нужна Божья помощь.",
    pattern: /(^|[^А-Яа-яЁё])(искушение|искушения|искушению|искушением)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «искупление»",
    closeLabel: "Закрыть",
    text: "Божье освобождение от греха ценой жертвы Иисуса Христа.",
    pattern: /(^|[^А-Яа-яЁё])(искупление|искупления|искуплению|искуплением)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «милость»",
    closeLabel: "Закрыть",
    text: "Божье сострадание и доброта к тем, кто нуждается в Его помощи.",
    pattern: /(^|[^А-Яа-яЁё])(милость|милости|милостью)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «блажен»",
    closeLabel: "Закрыть",
    text: "В Синодальном переводе означает «счастлив» или «благословен Богом». Речь идёт о глубоком счастье, которое приходит от жизни с Богом.",
    pattern: /(^|[^А-Яа-яЁё])(Блаженны|Блажен|блаженны|блаженство|блаженства|блаженного|блажен)(?=$|[^А-Яа-яЁё])/g
  },
  {
    label: "Подробнее о слове «твердь»",
    closeLabel: "Закрыть",
    text: "Небесный простор, видимое небо над землёй.",
    pattern: /(^|[^А-Яа-яЁё])(твердь)(?=$|[^А-Яа-яЁё])/i
  }
];

const RU_QUESTION_DEFINITIONS = [
  {
    label: "Подробнее о слове «напрасно»",
    closeLabel: "Закрыть",
    text: "Без уважения, легкомысленно, впустую или с ложной целью. Имя Господа не следует использовать в шутках, пустых выражениях или для обмана.",
    pattern: /(^|[^А-Яа-яЁё])(напрасно)(?=$|[^А-Яа-яЁё])/gi
  },
  {
    label: "Подробнее о слове «тук»",
    closeLabel: "Закрыть",
    text: "Изобилие и полное удовлетворение от Божьих благословений.",
    pattern: /(^|[^А-Яа-яЁё])(туком|тук)(?=$|[^А-Яа-яЁё])/i
  }
];

const EN_COMMON_DEFINITIONS = [
  {
    label: "More about burdens",
    closeLabel: "Close",
    text: "Difficulties, cares, and struggles of life that we can help one another carry.",
    pattern: /\b(Burdens|burdens)\b/g
  },
  {
    label: "More about grace",
    closeLabel: "Close",
    text: "God’s undeserved love, mercy, and help, given to us through Jesus Christ.",
    pattern: /\b(Grace|grace)\b/g
  },
  {
    label: "More about those who are outside",
    closeLabel: "Close",
    text: "People who do not belong to the Christian community.",
    pattern: /\b(Those who are outside|those who are outside)\b/g
  },
  {
    label: "More about fearing the Lord",
    closeLabel: "Close",
    text: "To fear the Lord means to deeply respect Him, recognize His authority, and seek to live according to His will.",
    pattern: /\b(fear\s+Yahweh|fear\s+the\s+Lord)\b/gi
  },
  {
    label: "More about those who are within",
    closeLabel: "Close",
    text: "Members of the Christian community who profess faith in Christ.",
    pattern: /\b(Those who are within|those who are within)\b/g
  },
  {
    label: "More about struck down",
    closeLabel: "Close",
    text: "Struck down — knocked down or brought low, but not destroyed.",
    pattern: /\b(struck down)\b/g
  },
  {
    label: "More about the cornerstone",
    closeLabel: "Close",
    text: "In ancient buildings, the cornerstone was the first and most important stone laid in the foundation. It determined the position and strength of the entire building. The Bible calls Jesus the cornerstone because everything in our faith is built on Him.",
    pattern: /\b(chief cornerstone|cornerstone)\b/g
  },
  {
    label: "More about refined gold",
    closeLabel: "Close",
    text: "Just as gold is refined by fire to remove impurities, trials refine and strengthen our faith. They reveal what is genuine in our hearts.",
    pattern: /\bbeing more precious than gold\b/g
  },
  {
    label: "More about Amen",
    closeLabel: "Close",
    text: "A Hebrew word meaning “Truly” or “So be it.” In the Bible, it affirms the truth of what is said and often concludes a prayer.",
    pattern: /\b(Amen|amen)\b/g
  },
  {
    label: "More about the wicked",
    closeLabel: "Close",
    text: "People who knowingly live without God and reject His way.",
    pattern: /\b(the wicked|The wicked)\b/g
  },
  {
    label: "More about salvation",
    closeLabel: "Close",
    text: "God’s rescue from sin and death through Jesus Christ.",
    pattern: /\b(Salvation|salvation)\b/g
  },
  {
    label: "More about Gospel",
    closeLabel: "Close",
    text: "The message of salvation, forgiveness, and eternal life through Jesus Christ.",
    pattern: /\b(Gospel|gospel)\b/g
  },
  {
    label: "More about prepare a place for you",
    closeLabel: "Close",
    text: "Jesus promises that believers will be with Him for eternity.",
    pattern: /\b(prepare a place for you)\b/gi
  },
  {
    label: "More about I am coming quickly",
    closeLabel: "Close",
    text: "Jesus promises that He will certainly return one day.",
    pattern: /\b(I am coming quickly|I come quickly)\b/gi
  },
  {
    label: "More about crown",
    closeLabel: "Close",
    text: "A symbol of the reward the Lord promises to those who remain faithful to Him.",
    pattern: /\b(Crown|crown|crowns)\b/g
  },
  {
    label: "More about anathema",
    closeLabel: "Close",
    text: "Under God's judgment; separated from God.",
    pattern: /\b(Anathema|anathema)\b/g
  },
  {
    label: "More about Maranatha",
    closeLabel: "Close",
    text: "\"Our Lord is coming\" or \"Come, Lord!\" — an ancient prayer of the early Christians.",
    pattern: /\b(Maranatha|maranatha)\b/g
  },
  {
    label: "More about repentance",
    closeLabel: "Close",
    text: "Turning from sin to God with faith and a desire to follow Him.",
    pattern: /\b(Repentance|repentance)\b/g
  },
  {
    label: "More about righteousness",
    closeLabel: "Close",
    text: "Being right with God and living in a way that pleases Him.",
    pattern: /\b(Righteousness|righteousness)\b/g
  },
  {
    label: "More about sanctification",
    closeLabel: "Close",
    text: "God’s work of making a person more holy and more like Christ.",
    pattern: /\b(Sanctification|sanctification)\b/g
  },
  {
    label: "More about covenant",
    closeLabel: "Close",
    text: "A sacred promise and relationship that God establishes with people.",
    pattern: /\b(Covenant|covenant)\b/g
  },
  {
    label: "More about temptation",
    closeLabel: "Close",
    text: "A test or pull toward sin, where we need God’s help to remain faithful.",
    pattern: /\b(Temptation|temptation)\b/g
  },
  {
    label: "More about redemption",
    closeLabel: "Close",
    text: "God’s rescue from sin through the costly sacrifice of Jesus Christ.",
    pattern: /\b(Redemption|redemption)\b/g
  },
  {
    label: "More about mercy",
    closeLabel: "Close",
    text: "God’s compassion and kindness toward those who need His help.",
    pattern: /\b(Mercy|mercy)\b/g
  }
];

const EN_QUESTION_DEFINITIONS = [
  {
    label: "More about in vain",
    closeLabel: "Close",
    text: "Without reverence, carelessly, needlessly, or for a false purpose. The LORD’s name should not be used in jokes, empty expressions, or to deceive others.",
    pattern: /\b(in vain)\b/gi
  }
];

const EN_OLD_TESTAMENT_DEFINITION = {
  label: "More about LORD",
  closeLabel: "Close",
  text: "In the Old Testament, this often represents God’s personal name, Yahweh.",
  pattern: /\b(LORD|Lord|lord)\b/g,
  maxMatches: 1
};

export function addInlineWordHelp(text, options = {}) {
  if (!text) return "";

  const {
    lang = "ru",
    isOldTestament = false,
    includeQuestionTerms = false,
    suppressOldTestamentLordHelp = false,
    verseRef = null,
    classes,
    shownDefinitions = null
  } = options;

  const isEnglishIsaiah714 = lang === "en" && isVerseReference(verseRef, "isaiah", 7, "14");
  const resolvedIsOldTestament = !suppressOldTestamentLordHelp
    && !isEnglishIsaiah714
    && (verseRef ? isOldTestamentBook(verseRef) : isOldTestament);
  let safeText = escapeHtml(text);

  if (lang === "ru") {
    return insertHelpButtons(
      safeText,
      [
        ...RU_COMMON_DEFINITIONS,
        ...(includeQuestionTerms ? RU_QUESTION_DEFINITIONS : []),
        ...getVerseSpecificDefinitions(lang, verseRef)
      ],
      classes,
      { shownDefinitions }
    );
  }

  const definitions = [];

  if (lang === "en" && resolvedIsOldTestament) {
    definitions.push(EN_OLD_TESTAMENT_DEFINITION);
  }

  if (lang === "en") {
    definitions.push(...EN_COMMON_DEFINITIONS);
  }

  if (lang === "en" && includeQuestionTerms) {
    definitions.push(...EN_QUESTION_DEFINITIONS);
  }

  definitions.push(...getVerseSpecificDefinitions(lang, verseRef));

  return insertHelpButtons(safeText, definitions, classes, { shownDefinitions });
}
