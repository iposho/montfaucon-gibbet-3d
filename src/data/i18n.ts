import type { AtmosphereId, CameraPresetId } from './montfauconData';

export type Language = 'ru' | 'en' | 'fr';

export const SUPPORTED_LANGUAGES: { code: Language; label: string; nativeName: string }[] = [
  { code: 'ru', label: 'RU', nativeName: 'Русский' },
  { code: 'en', label: 'EN', nativeName: 'English' },
  { code: 'fr', label: 'FR', nativeName: 'Français' },
];

export interface LocalizedCameraText {
  label: string;
  shortLabel: string;
}

export interface LocalizedHotspotText {
  title: string;
  subtitle: string;
  description: string;
  dimensions: string;
}

export interface LocalizedPlateText {
  title: string;
  source: string;
  year: string;
  description: string;
}

export interface TimelineEntry {
  year: string;
  title: string;
  detail: string;
}

export interface SourceEntry {
  /** Author, title, date and shelfmark. */
  ref: string;
  /** What the source shows and how the model relates to it. */
  note: string;
  url: string;
}

export interface NotableFigure {
  year: string;
  name: string;
  role: string;
}

export interface LocaleBundle {
  documentTitle: string;
  /** Toast shown when the author's easter-egg monk is tapped. */
  easterEgg: { title: string; text: string };
  /** Free-view mode: button texts live in `dock`, the how-to toast here (limits must match FREE_VIEW_LIMITS). */
  freeView: { title: string; desktop: string; touch: string };
  canvasAriaLabel: string;
  header: {
    title: string;
    subtitle: string;
    years: string;
    location: string;
    hotspotsButton: string;
    hotspotsTooltip: string;
    archiveButton: string;
    languageLabel: string;
    githubLabel: string;
    githubTooltip: string;
  };
  dock: {
    showPanel: string;
    hidePanel: string;
    toggleTooltip: string;
    cutaway: string;
    cutawayTooltip: string;
    freeView: string;
    freeViewTooltip: string;
    autoOrbit: string;
    autoOrbitTooltip: string;
    birds: string;
    birdsTooltip: string;
    figures: string;
    figuresTooltip: string;
    windLabel: string;
    windTooltip: string;
    timeLabel: string;
    timeTooltip: string;
    audioOnTooltip: string;
    audioOffTooltip: string;
    audioAriaLabel: string;
  };
  hotspotCard: {
    closeAria: string;
  };
  webglFallback: {
    imageAlt: string;
    title: string;
    description: string;
  };
  archiveModal: {
    title: string;
    subtitle: string;
    closeAria: string;
    tabPlates: string;
    tabHistory: string;
    plateCounterPrefix: string;
    selectPlateLabel: string;
    historyLead: string;
    specsTitle: string;
    specs: { label: string; value: string }[];
    timelineTitle: string;
    timeline: TimelineEntry[];
    notableTitle: string;
    notableFigures: NotableFigure[];
    literatureTitle: string;
    literatureText: string;
    sourcesTitle: string;
    sources: SourceEntry[];
    wikiNote: string;
  };
  cameras: Record<CameraPresetId, LocalizedCameraText>;
  atmospheres: Record<AtmosphereId, { label: string; shortLabel: string }>;
  hotspots: Record<string, LocalizedHotspotText>;
  plates: Record<string, LocalizedPlateText>;
}

export const LOCALES: Record<Language, LocaleBundle> = {
  ru: {
    documentTitle: 'Монфокон — 3D Панорама',
    freeView: {
      title: 'Свободный обзор',
      desktop: 'Мышь — осмотреться, W A S D или стрелки — идти, R / F — вверх и вниз, Shift — быстрее, колесо — вперёд и назад, Esc — выход. Нельзя: дальше 88 м от холма, ниже земли и сквозь здание (над крышей можно).',
      touch: 'Один палец — осмотреться. Два пальца: сдвиг — вбок и вверх-вниз, щипок — вперёд и назад. Нельзя: дальше 88 м от холма, ниже земли и сквозь здание (над крышей можно).',
    },
    easterEgg: { title: 'Вы нашли монаха', text: 'Пасхалка автора. Стоит на площадке у лестницы и молча приглядывает за виселицей.' },
    canvasAriaLabel: 'Интерактивная 3D панорама Монфокона',
    header: {
      title: 'Монфокон',
      subtitle: 'Gibet de Montfaucon',
      years: 'ок. 1303–1760',
      location: 'Париж',
      hotspotsButton: 'Метки',
      hotspotsTooltip: 'Показать или скрыть исторические метки на модели',
      archiveButton: 'Архив и история',
      languageLabel: 'Выбор языка',
      githubLabel: 'GitHub',
      githubTooltip: 'Открыть репозиторий проекта на GitHub',
    },
    dock: {
      showPanel: 'Панель управления',
      hidePanel: 'Скрыть панель',
      toggleTooltip: 'Скрыть или показать панель управления (клавиша H)',
      cutaway: 'Разрез',
      cutawayTooltip: 'Показать сводчатый склеп-костницу внутри каменного цоколя',
      freeView: 'Свободный обзор',
      freeViewTooltip: 'Свободная камера: ходьба и полёт над холмом с ограничениями (Esc — выход)',
      autoOrbit: 'Облёт',
      autoOrbitTooltip: 'Плавный круговой облёт памятника',
      birds: 'Птицы',
      birdsTooltip: 'Включить или выключить стаю воронов над холмом',
      figures: 'Висельники',
      figuresTooltip: 'Показать или скрыть исторические силуэты в пролётах виселицы',
      windLabel: 'Сила ветра',
      windTooltip: 'Сила ветра на холме',
      timeLabel: 'Время суток',
      timeTooltip: 'Время суток: ночь, рассвет, день, закат',
      audioOnTooltip: 'Выключить звуки холма и ветра',
      audioOffTooltip: 'Включить звуки ветра и воронов',
      audioAriaLabel: 'Переключить звук',
    },
    hotspotCard: {
      closeAria: 'Закрыть описание',
    },
    webglFallback: {
      imageAlt: 'Рендер 3D-модели виселицы Монфокон: П-образная колоннада и лестница',
      title: 'WebGL недоступен в текущем браузере',
      description:
        'Для запуска интерактивной 3D панорамы Монфокона включите аппаратное ускорение WebGL.',
    },
    archiveModal: {
      title: 'Монфокон — чертежи и историческая справка',
      subtitle:
        'Реконструкция по чертежам Эжена Виолле-ле-Дюка, трудам Анри Соваля и материалам Википедии',
      closeAria: 'Закрыть архив',
      tabPlates: 'Чертежи и гравюры',
      tabHistory: 'История и хроника',
      plateCounterPrefix: 'Лист',
      selectPlateLabel: 'Выберите материал',
      historyLead:
        'Монфокон (фр. Gibet de Montfaucon) — крупнейшая и самая известная королевская виселица (fourches patibulaires) средневекового Парижа и всего Королевства Франция. Монументальное каменное сооружение возвышалось на холме к северо-востоку от городских стен — примерно в 150 метрах от нынешней площади Полковника Фабьена в X округе Парижа.',
      specsTitle: 'Архитектурные параметры (по Совалю и Виолле-ле-Дюку)',
      specs: [
        { label: 'Основание (цоколь)', value: 'ок. 14 × 10 м (по описаниям — около 7 × 6 туазов); в модели 14,4 × 12,4 м' },
        { label: 'Высота цоколя', value: '4–6 м в зависимости от источника (в модели 4,6 м)' },
        { label: 'Каменные столбы', value: '16 столбов из тёсаного известняка (~10 м)' },
        { label: 'Общая высота', value: 'до 15–16 м над вершиной холма' },
        { label: 'Вместимость', value: 'до 45–60 казнённых в три яруса' },
        { label: 'Подвал-оссуарий (B)', value: 'Стрельчатый свод внутри цоколя, пролёт ~5,4 м' },
        { label: 'Колодец-люк (C)', value: 'Центральный квадратный люк ~1,4 × 1,4 м в полу площадки' },
        { label: 'Вентиляция и доступ', value: 'Большая стрельчатая арка с малой дубовой дверью-вычисткой (D) + открытая лестница (a) с парапетами' },
        { label: 'Расположение', value: 'Холм Монфокон, дорога на Мо (ныне X округ)' },
      ],
      timelineTitle: 'Хронология',
      timeline: [
        {
          year: 'XI–XIII вв.',
          title: 'Первые деревянные виселицы',
          detail:
            'На холме Монфокон (название, возможно, восходит к некоему графу Фалько или Фульку) возводятся первые деревянные королевские виселицы; при Людовике IX Святом и Филиппе III место становится главным местом казней.',
        },
        {
          year: 'после 1303 · 1416',
          title: 'Каменный монумент и портик на 16 столбах',
          detail:
            'Каменный монумент появляется вскоре после 1303 года; перестройку традиционно связывают с Ангерраном де Мариньи, но эта атрибуция, возможно, романтизирована. Портик на 16 столбах относят к перестройке 1416 года; в 1425 году вокруг восстановлена небольшая ограда, а монумент побелён известью. По иронии судьбы 30 апреля 1315 года сам Мариньи был повешен на Монфоконе.',
        },
        {
          year: '1328',
          title: 'Казнь Пьера Реми',
          detail:
            'Казначей Карла IV Красивого Пьер Реми был повешен на Монфоконе в мае 1328 года. Предание о том, что он ранее руководил ремонтом виселицы, источниками надёжно не подтверждается.',
        },
        {
          year: '1607–1629',
          title: 'Госпиталь Сен-Луи и упадок',
          detail:
            'Строительство Генрихом IV госпиталя Сен-Луи рядом с холмом и разрастание парижских предместий приводят к прекращению казней при Людовике XIII; сооружение постепенно ветшает.',
        },
        {
          year: '1760',
          title: 'Окончательный снос',
          detail:
            'Развалины Монфокона сносят в 1760 году, перенося королевскую виселицу дальше к северо-востоку (к заставе Комба).',
        },
        {
          year: '1954',
          title: 'Археологическая находка',
          detail:
            'При строительстве гаража по адресу 53, rue de la Grange-aux-Belles (X округ) в 1954 году были обнаружены остатки столбов, напоминающих виселицу, остатки мощения и кости женщины. О виселице напоминают две таблички «Histoire de Paris» — на улице де Мо и на углу улиц Гранж-о-Бель и Эклюз-Сен-Мартен.',
        },
      ],
      notableTitle: 'Известные казнённые и выставленные в Монфоконе',
      notableFigures: [
        { year: '1278', name: 'Пьер де ла Бросс', role: 'Камергер и фаворит короля Филиппа III Смелого' },
        { year: '1315', name: 'Ангерран де Мариньи', role: 'Советник и казначей Филиппа IV Красивого' },
        { year: '1328', name: 'Пьер Реми', role: 'Суринтендант финансов Карла IV Красивого, сеньор де Монтиньи' },
        { year: '1409', name: 'Жан де Монтагю', role: 'Великий магистр двора при Карле VI (обезглавлен у Шампо, тело выставлено в Монфоконе)' },
        { year: '1484', name: 'Оливье ле Дэн', role: 'Цирюльник и приближённый Людовика XI' },
        { year: '1527', name: 'Жак де Бон де Самблансе', role: 'Сюринтендант финансов Франциска I' },
        { year: '1572', name: 'Адмирал Гаспар де Колиньи', role: 'Тело выставлено после Варфоломеевской ночи' },
      ],
      literatureTitle: 'В литературе и культуре',
      literatureText:
        'Мрачный образ Монфокона и его подземного склепа-костницы увековечен в финале романа Виктора Гюго «Собор Парижской Богоматери» (1831), где Квазимодо спускается в склеп Монфокона, чтобы остаться рядом с Эсмеральдой; Монфокон упоминается и в приписываемой Франсуа Вийону «Трапезе близ Монфокона» (La Repeue faicte auprès de Montfaulcon).',
      sourcesTitle: 'Источники и сверка с моделью',
      sources: [
        {
          ref: 'Жан Фуке, «Большие французские хроники», ок. 1455–1460 (BnF, Français 6465, л. 236)',
          note:
            'Самое раннее подробное изображение. Низкий цоколь, столбы с заострёнными навершиями и два яруса балок — посередине высоты и наверху. Столбы стоят и по ближней стороне, а не буквой «П». В модели ярусов три и одна сторона открыта.',
          url: 'https://gallica.bnf.fr/ark:/12148/btv1b10538041t/f521',
        },
        {
          ref: 'Клод Шастийон, вид госпиталя Сен-Луи, 1608',
          note:
            'Виселица ещё стояла. Со стороны госпиталя виден длинный ряд примерно из шести столбов, два яруса балок, низкий цоколь с маленькой арочной дверью, тропа от неё вниз и крест на склоне. Шесть столбов на этой стороне совпадают с задней стеной модели; число ярусов и место двери — нет.',
          url: 'https://commons.wikimedia.org/wiki/File:HopitalstLouis1608.jpg',
        },
        {
          ref: 'План Парижа Вассальё, 1609',
          note:
            'Условный значок: высокая решётчатая башня на холме «Mont Foucon», рядом крест у тропы и две малые виселицы. Пропорции по нему читать нельзя; положение креста у подъёма с моделью согласуется.',
          url: 'https://commons.wikimedia.org/wiki/File:Montfaucon-in-medieval-period-800x1032.jpg',
        },
        {
          ref: 'Анри Соваль, «История и разыскания древностей Парижа», 1724 (в пересказе Ф. Майяра, 1863)',
          note:
            'Цоколь 2–3 туаза в высоту, 6–7 в длину и 5–6 в ширину (около 4–6 × 12–14 × 10–12 м), 10–12 рядов кладки; 16 квадратных столбов по 32–33 фута; балки «на половине высоты и на вершине» — то есть два яруса; пандус с прочной дверью, погреб в середине. Модель: 14,4 × 12,4 × 4,6 м, столбы 9,8 м — в плане чуть больше верхней границы, столбы чуть ниже.',
          url: 'https://www.gutenberg.org/ebooks/62106',
        },
        {
          ref: 'Фирмен Майяр, «Виселица Монфокон», Париж, 1863 — гравюра Lacoste jeune',
          note:
            'Отсюда взята гравюра с арочным входом и лестницей (лист 3 архива). На ней тоже два яруса балок; портал над лестницей в модели сделан по ней.',
          url: 'https://gallica.bnf.fr/ark:/12148/bpt6k6465798h/f12',
        },
        {
          ref: 'Эжен Виолле-ле-Дюк, «Словарь французской архитектуры», т. 5, 1861',
          note:
            'Основа модели: план, разрез и вид с дороги. Три яруса балок Виолле-ле-Дюк вывел рассуждением, а не взял из изображений; более ранние источники показывают два. Это главное расхождение модели с ними.',
          url: 'https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle/Fourches_patibulaires',
        },
      ],
      wikiNote:
        'По материалам Википедии, «Словаря французской архитектуры» Э. Виолле-ле-Дюка, Соваля (в пересказе Ф. Майяра) и изображений XV–XVII веков.',
    },
    cameras: {
      panorama: { label: 'Панорама холма', shortLabel: 'Панорама' },
      engraving: { label: 'Вид со стороны госпиталя Сен-Луи (сверху, с юго-востока)', shortLabel: 'С госпиталя' },
      entrance: { label: 'Лестница и цоколь', shortLabel: 'Вход' },
      vault: { label: 'Разрез цоколя и склеп', shortLabel: 'Склеп' },
      parisView: { label: 'Вид на средневековый Париж', shortLabel: 'На Париж' },
      aerial: { label: 'Полёт ворона (план)', shortLabel: 'Сверху' },
      roadWalk: { label: 'Дорога из Парижа в Мо', shortLabel: 'Дорога' },
    },
    atmospheres: {
      overcast: { label: 'Пасмурный день', shortLabel: 'Пасмурно' },
      dusk: { label: 'Багровый закат', shortLabel: 'Закат' },
      fog: { label: 'Утренний туман', shortLabel: 'Туман' },
      night: { label: 'Лунная ночь', shortLabel: 'Ночь' },
      storm: { label: 'Гроза с ливнем', shortLabel: 'Гроза' },
    },
    hotspots: {
      pillars: {
        title: 'Шестнадцать каменных столбов',
        subtitle: 'П-образная колоннада в три яруса',
        description:
          'Каменный Монфокон, возведённый вскоре после 1303 года (перестройку традиционно связывают с Мариньи) и обновлённый в XV веке, насчитывал 16 массивных столбов из тёсаного известняка высотой около 10 метров. По иронии судьбы оба министра — и Мариньи (1315), и Реми (1328) — были повешены именно здесь.',
        dimensions: '16 столбов · высота ~10 м · 3 яруса',
      },
      beams: {
        title: 'Дубовые перекладины и цепи',
        subtitle: 'Трёхъярусный деревянный каркас',
        description:
          'Между каменными столбами крепились толстые дубовые балки с подкосами в три яруса, образуя до 45 пролётов. На кованых железных цепях и крюках могли одновременно оставаться до 45–60 казнённых, включая знаменитых государственных узников (Самблансе, Монтагю, адмирала Колиньи); для подъёма служили длинные приставные лестницы.',
        dimensions: '45 пролётов · дуб и кованое железо',
      },
      podium: {
        title: 'Каменный цоколь и сводчатый склеп',
        subtitle: 'Подземная костница (charnier)',
        description:
          'Монументальный каменный массив (около 14 × 10–12 м и 4,6 м в высоту) с выступающим цокольным поясом и карнизом защищал площадку от зверей и подкопов. С западной стороны, ближе к северному краю, в кладке выбита огромная стрельчатая арка, заполненная тёсаным камнем; в ней — небольшая дубовая «дверь для вычистки» склепа (porte de vidange, D на плане Виолле-ле-Дюка), у порога которой лежит россыпь костей. Под площадкой, по центру массива, находился склеп B (у Соваля — «cave» для тел, остающихся там «до полного разрушения скелета»); тела и обломки сбрасывали в него через отверстие C в полу верхней площадки. Внутренний облик склепа (свод, рёбра) — реконструкция: на плане он обозначен лишь пунктиром.',
        dimensions: '14 × 12 м · высота цоколя 4,6 м',
      },
      stairs: {
        title: 'Открытая лестница и пилоны',
        subtitle: 'Прямой подъём в проёме четвёртого фасада',
        description:
          'На четвёртой, открытой стороне цоколя в кладку был врезан прямой проём шириной около 3,2 м. В нём поднимались 20 каменных ступеней к мощёной площадке. Снаружи лестницу обрамляли два высоких парапета с каменными козырьками, завершавшиеся у подножия квадратными пилонами с фигурными навершиями — как на разрезе и плане Виолле-ле-Дюка.',
        dimensions: '20 каменных ступеней · 2 парапета с пилонами',
      },
      cross: {
        title: 'Придорожный каменный крест',
        subtitle: 'У подножия холма на дороге в Мо',
        description:
          'У подножия холма, на развилке королевской дороги из Парижа в Мо (ныне район предместья Сен-Мартен), стоял каменный готический крест на ступенчатом постаменте. Перед ним священник принимал последнюю исповедь осуждённых перед восхождением на вершину Монфокона.',
        dimensions: 'Готический крест · известняк',
      },
      paris: {
        title: 'Панорама средневекового Парижа',
        subtitle: 'Стены Карла V и Собор Парижской Богоматери',
        description:
          'Холм Монфокон возвышался к северо-востоку от крепостной стены Карла V (ныне в 150 м от площади Полковника Фабьена в X округе). Отсюда открывалась панорама городских башен и двойных башен собора Нотр-Дам со шпилем, а силуэт виселицы был виден путникам за многие километры.',
        dimensions: 'Северо-восточный пригород · ок. 1,5 км от стен',
      },
      'saint-louis': {
        title: 'Госпиталь Сен-Луи',
        subtitle: 'Основан Генрихом IV в 1607–1612 гг.',
        description:
          'Возведение госпиталя Сен-Луи неподалёку от холма стало одной из главных причин упадка Монфокона при Людовике XIII и его окончательного сноса в 1760 году. Известные панорамные гравюры XVII века изображают холм Монфокон именно со стороны павильонов и садовых стен госпиталя.',
        dimensions: 'XVII век · кирпич, известняк и аспидная кровля',
      },
      well: {
        title: 'Центральный колодец-костница',
        subtitle: 'Каменный люк (C) в полу верхней площадки',
        description:
          'В самом центре мощёной площадки располагался глубокий каменный колодец-люк с массивной плитой и кованым железным кольцом, ведущий прямо в подземный сводчатый склеп (charnier). Сюда сбрасывали останки, когда цепи на балках освобождали для новых казнённых.',
        dimensions: 'Люк 1,4 × 1,4 м · глубина свода ~4,5 м',
      },
    },
    plates: {
      'viollet-section': {
        title: 'Разрез и план Монфокона (лист 1)',
        source: 'Эжен Виолле-ле-Дюк, «Словарь французской архитектуры»',
        year: '1854–1868',
        description:
          'Архитектурный разрез показывает трёхъярусную конструкцию из 16 столбов, входную лестницу (a), стрельчатый свод склепа-костницы и план верхней площадки с люком (C) над подземной камерой (B).',
      },
      'viollet-perspective': {
        title: 'Перспективный вид с дороги (лист 2)',
        source: 'Эжен Виолле-ле-Дюк, гравюра Бадуро',
        year: '1854–1868',
        description:
          'Классический ракурс с холма: монументальный каменный цоколь, три яруса перекладин, просёлочная дорога, придорожный каменный крест и очертания парижских стен на горизонте.',
      },
      'front-gate': {
        title: 'Парадный арочный вход и лестница',
        source: 'Фирмен Майяр, «Виселица Монфокон» (Париж, 1863), гравюра Lacoste jeune',
        year: '1863',
        description:
          'Вид со стороны открытого четвёртого фасада: массивные распахнутые дубовые ворота в каменной арке, ступени, ведущие на платформу, и придорожный крест на склоне.',
      },
      'fouquet-chroniques': {
        title: 'Монфокон на миниатюре Жана Фуке',
        source: 'Жан Фуке, «Большие французские хроники» (BnF, Français 6465, л. 236)',
        year: 'ок. 1455–1460',
        description:
          'Фрагмент миниатюры с казнью амальрикан: виселица на холме между башнями Парижа. Низкий каменный цоколь, массивные столбы с заострёнными навершиями, два яруса балок с повешенными. Старейшее подробное изображение каменного Монфокона.',
      },
      'chastillon-1608': {
        title: 'Монфокон на виде госпиталя Сен-Луи',
        source: 'Клод Шастийон, гравюра вида госпиталя Сен-Луи',
        year: '1608',
        description:
          'Левый верхний угол большой гравюры: виселица на вершине холма со стороны госпиталя. Видны два яруса балок, низкий цоколь с маленькой арочной дверью, извилистая тропа и высокий крест на склоне слева. Изображение сделано, когда сооружение ещё стояло.',
      },
      'vassalieu-1609': {
        title: '«Mont Foucon» на плане Вассальё',
        source: 'План Парижа Вассальё (фрагмент)',
        year: '1609',
        description:
          'Холм с виселицей к северо-востоку от церкви Сен-Лоран и «Дома зачумлённых» на месте будущего госпиталя Сен-Луи. Виселица нарисована условной решётчатой башней; рядом крест у тропы и две малые виселицы.',
      },
      'recon-overcast': {
        title: 'Рендер 3D-модели проекта',
        source: 'Скриншот интерактивной модели (вид «Гравюра»)',
        year: '2026',
        description:
          'Кадр из интерактивной 3D-модели: П-образная колоннада из 16 столбов в три яруса на каменном цоколе, открытая лестница с парапетами на стороне входа, придорожный крест и деревни за холмом. Модель построена по плану и разрезу Виолле-ле-Дюка; это иллюстрация проекта, а не исторический источник.',
      },
      'paris-plaque': {
        title: 'Памятная табличка «Histoire de Paris»',
        source: 'Париж, X округ (улица де ла Гранж-о-Бель)',
        year: 'Современность',
        description:
          'Исторический знак на месте, где возвышался Монфокон. Упоминает Людовика Святого, Пьера де ла Бросса (1276/1278), Пьера Реми (1335), снос в 1760 году и археологическую находку остатков двух столбов в 1954 году.',
      },
    },
  },

  en: {
    documentTitle: 'Montfaucon Gibbet — Interactive 3D Panorama',
    freeView: {
      title: 'Free view',
      desktop: 'Mouse: look around. W A S D or arrows: walk. R / F: up and down. Shift: faster. Wheel: forward / back. Esc: leave. Limits: no further than 88 m from the hill, never below ground, never through the building (flying over the roof is fine).',
      touch: 'One finger: look around. Two fingers: drag to move sideways and up / down, pinch to go forward / back. Limits: no further than 88 m from the hill, never below ground, never through the building (flying over the roof is fine).',
    },
    easterEgg: { title: 'You found the monk', text: 'The author’s easter egg. He stands on the platform by the stair and quietly watches over the gibbet.' },
    canvasAriaLabel: 'Interactive 3D panorama of the Gibbet of Montfaucon',
    header: {
      title: 'Gibbet of Montfaucon',
      subtitle: 'Royal Gallows of Paris',
      years: 'c. 1303–1760',
      location: 'Paris',
      hotspotsButton: 'Markers',
      hotspotsTooltip: 'Show or hide architectural markers on the 3D scene',
      archiveButton: 'Archive & History',
      languageLabel: 'Select language',
      githubLabel: 'GitHub',
      githubTooltip: 'Open project repository on GitHub',
    },
    dock: {
      showPanel: 'Controls',
      hidePanel: 'Hide Controls',
      toggleTooltip: 'Collapse or expand controls (Key H)',
      cutaway: 'Cutaway',
      cutawayTooltip: 'Reveal the vaulted underground charnel house inside the stone base',
      freeView: 'Free view',
      freeViewTooltip: 'Free camera: walk and fly over the hill within limits (Esc to leave)',
      autoOrbit: 'Orbit',
      autoOrbitTooltip: 'Smoothly orbit around the monument',
      birds: 'Birds',
      birdsTooltip: 'Toggle circling and perched ravens on or off',
      figures: 'Hanged',
      figuresTooltip: 'Toggle historical shrouded silhouettes suspended in the gallows bays',
      windLabel: 'Wind strength',
      windTooltip: 'Hilltop wind intensity',
      timeLabel: 'Time of day',
      timeTooltip: 'Time of day: night, dawn, day, dusk',
      audioOnTooltip: 'Mute hilltop wind and ambient sounds',
      audioOffTooltip: 'Enable hilltop wind and raven ambience',
      audioAriaLabel: 'Toggle ambient audio',
    },
    hotspotCard: {
      closeAria: 'Close details',
    },
    webglFallback: {
      imageAlt: 'Render of the 3D model of the Gibbet of Montfaucon: a U-shaped colonnade with its stair',
      title: 'WebGL is unavailable in this browser',
      description:
        'Please enable hardware-accelerated WebGL to explore the interactive 3D panorama of Montfaucon.',
    },
    archiveModal: {
      title: 'Gibbet of Montfaucon — Plates & Historical Chronicle',
      subtitle:
        'Reconstructed from Eugène Viollet-le-Duc’s architectural drawings, Henri Sauval’s accounts, and Wikipedia sources',
      closeAria: 'Close archive',
      tabPlates: 'Plates & Drawings',
      tabHistory: 'History & Chronicle',
      plateCounterPrefix: 'Plate',
      selectPlateLabel: 'Select archival plate',
      historyLead:
        'The Gibbet of Montfaucon (French: Gibet de Montfaucon) was the principal royal gallows (fourches patibulaires) of medieval Paris and the Kingdom of France. Standing atop a prominent mound northeast of the city walls—about 150 meters from today’s Place du Colonel-Fabien in the 10th arrondissement—it served as both an execution site and a stark monument of royal justice visible for miles.',
      specsTitle: 'Architectural Specifications (Sauval & Viollet-le-Duc)',
      specs: [
        { label: 'Masonry Base', value: 'approx. 14 × 10 m (about 7 × 6 toises per the descriptions); 14.4 × 12.4 m in the model' },
        { label: 'Podium Height', value: '4–6 m depending on the source (4.6 m in the model)' },
        { label: 'Stone Pillars', value: '16 rough-hewn limestone pillars (~10 m tall)' },
        { label: 'Total Height', value: 'up to 15–16 m above the hilltop' },
        { label: 'Capacity', value: '45–60 suspended bodies across 3 tiers' },
        { label: 'Ossuary Cellar (B)', value: 'Pointed Gothic barrel vault inside podium (~5.4 m span)' },
        { label: 'Charnel Well (C)', value: 'Central ~1.4 × 1.4 m stone trapdoor in upper courtyard' },
        { label: 'Access & Grate', value: 'Large pointed arch with a small oak emptying door (D) + open stair flanked by parapets and newels (a)' },
        { label: 'Location', value: 'Butte de Montfaucon, road to Meaux (10th arr.)' },
      ],
      timelineTitle: 'Historical Timeline',
      timeline: [
        {
          year: '11th–13th c.',
          title: 'Early Wooden Gallows',
          detail:
            'Its name possibly derives from a Count Falco or Fulco; the mound north of Paris first hosted timber royal gallows. Under Louis IX (Saint Louis) and Philip III, it became the primary royal execution ground outside the city.',
        },
        {
          year: 'after 1303 · 1416',
          title: 'Stone Monument and the 16-Pillar Portico',
          detail:
            'A stone monument appears soon after 1303; its rebuilding is traditionally linked to Enguerrand de Marigny, though that attribution may be romanticised. The 16-pillar portico is dated to the rebuilding of 1416; in 1425 a small enclosure was restored around it and the whole was whitewashed. In a famous twist of fate, Marigny himself was hanged at Montfaucon on April 30, 1315.',
        },
        {
          year: '1328',
          title: 'Execution of Pierre Rémy',
          detail:
            'Royal treasurer Pierre Rémy under Charles IV the Fair was hanged at Montfaucon in May 1328. The tradition that he earlier oversaw repairs to the gibbet is not reliably supported by the sources.',
        },
        {
          year: '1607–1629',
          title: 'Hôpital Saint-Louis & Decline',
          detail:
            'After Henry IV founded Hôpital Saint-Louis nearby and Paris’s northern suburbs expanded, executions ceased under Louis XIII and the stone pillars fell into ruin.',
        },
        {
          year: '1760',
          title: 'Final Demolition',
          detail:
            'The remaining ruins of Montfaucon were permanently dismantled in 1760 as urbanization overtook the former outskirts of Paris.',
        },
        {
          year: '1954',
          title: 'Archaeological Discovery',
          detail:
            'In 1954, construction of a garage at 53 rue de la Grange-aux-Belles (10th arrondissement) uncovered the remains of pillars suggesting a gibbet, some paving and a woman’s bones. Two “Histoire de Paris” plaques recall the gibbet — on rue de Meaux and at the corner of rue de la Grange-aux-Belles and rue des Écluses-Saint-Martin.',
        },
      ],
      notableTitle: 'Notable Historical Figures Hanged or Displayed',
      notableFigures: [
        { year: '1278', name: 'Pierre de La Brosse', role: 'Grand Chamberlain and favorite of King Philip III' },
        { year: '1315', name: 'Enguerrand de Marigny', role: 'Chamberlain and minister to Philip IV the Fair' },
        { year: '1328', name: 'Pierre Rémy', role: 'Treasurer / superintendent of finances under Charles IV the Fair, seigneur de Montigny' },
        { year: '1409', name: 'Jean de Montagu', role: 'Grand Master of France under Charles VI (beheaded at Les Halles, body displayed at Montfaucon)' },
        { year: '1484', name: 'Olivier le Daim', role: 'Barber and confidant of Louis XI' },
        { year: '1527', name: 'Jacques de Beaune de Semblançay', role: 'Superintendent of Finances to Francis I' },
        { year: '1572', name: 'Admiral Gaspard de Coligny', role: 'Body hung after the St. Bartholomew’s Day Massacre' },
      ],
      literatureTitle: 'Literary & Cultural Legacy',
      literatureText:
        'Montfaucon and its underground charnel vault appear memorably in the tragic finale of Victor Hugo’s novel The Hunchback of Notre-Dame (Notre-Dame de Paris, 1831), where Quasimodo crawls into the cave of Montfaucon to die embracing Esmeralda, and the site is named in “La Repeue faicte auprès de Montfaulcon”, a poem attributed to François Villon.',
      sourcesTitle: 'Sources and how the model compares',
      sources: [
        {
          ref: 'Jean Fouquet, Grandes Chroniques de France, c. 1455–1460 (BnF, Français 6465, fol. 236)',
          note:
            'The earliest detailed depiction. A low base, pillars with pointed caps and two tiers of beams, at mid-height and at the top. Pillars also stand along the near side instead of forming a U. The model has three tiers and one open side.',
          url: 'https://gallica.bnf.fr/ark:/12148/btv1b10538041t/f521',
        },
        {
          ref: 'Claude Chastillon, view of the Hôpital Saint-Louis, 1608',
          note:
            'Drawn while the gibbet still stood. From the hospital side it shows a long row of about six pillars, two tiers of beams, a low base with a small arched door, a path winding down from it and a cross on the slope. Six pillars on that side match the model’s back wall; the number of tiers and the place of the door do not.',
          url: 'https://commons.wikimedia.org/wiki/File:HopitalstLouis1608.jpg',
        },
        {
          ref: 'Vassalieu’s plan of Paris, 1609',
          note:
            'A schematic sign: a tall lattice tower on the “Mont Foucon” mound, with a cross beside the path and two small gallows. Proportions cannot be read from it; the cross beside the approach agrees with the model.',
          url: 'https://commons.wikimedia.org/wiki/File:Montfaucon-in-medieval-period-800x1032.jpg',
        },
        {
          ref: 'Henri Sauval, Histoire et recherches des antiquités de la ville de Paris, 1724 (as retold by F. Maillard, 1863)',
          note:
            'Base 2–3 toises high, 6–7 long and 5–6 wide (about 4–6 × 12–14 × 10–12 m) in 10–12 courses; 16 square pillars of 32–33 feet; beams “at half their height and at their top”, which makes two tiers; a ramp closed by a solid door and a cellar in the middle. The model is 14.4 × 12.4 × 4.6 m with 9.8 m pillars: slightly above the upper bound in plan, slightly short in pillar height.',
          url: 'https://www.gutenberg.org/ebooks/62106',
        },
        {
          ref: 'Firmin Maillard, Le gibet de Montfaucon, Paris, 1863 — engraving by Lacoste jeune',
          note:
            'The source of the arched entrance and stair engraving (plate 3 of this archive). It also shows two tiers of beams; the model’s gateway over the stair follows it.',
          url: 'https://gallica.bnf.fr/ark:/12148/bpt6k6465798h/f12',
        },
        {
          ref: 'Eugène Viollet-le-Duc, Dictionnaire raisonné de l’architecture française, vol. 5, 1861',
          note:
            'The basis of the model: plan, section and view from the road. Viollet-le-Duc arrived at three tiers of beams by deduction, not from a depiction; the earlier sources show two. This is the main difference between the model and them.',
          url: 'https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle/Fourches_patibulaires',
        },
      ],
      wikiNote:
        'Compiled from Wikipedia (EN/FR), Viollet-le-Duc’s Dictionnaire raisonné, Sauval (as retold by F. Maillard) and 15th–17th-century depictions.',
    },
    cameras: {
      panorama: { label: 'Hilltop Panorama', shortLabel: 'Panorama' },
      engraving: { label: 'View from the Hôpital Saint-Louis side (raised, from the south-east)', shortLabel: 'Hospital' },
      entrance: { label: 'Staircase & Podium', shortLabel: 'Entrance' },
      vault: { label: 'Podium Cutaway & Charnel Vault', shortLabel: 'Vault' },
      parisView: { label: 'Vista of Medieval Paris', shortLabel: 'Paris' },
      aerial: { label: 'Raven’s View (Plan)', shortLabel: 'Aerial' },
      roadWalk: { label: 'Road from Paris to Meaux', shortLabel: 'Road' },
    },
    atmospheres: {
      overcast: { label: 'Overcast Day', shortLabel: 'Overcast' },
      dusk: { label: 'Crimson Dusk', shortLabel: 'Dusk' },
      fog: { label: 'Morning Fog', shortLabel: 'Fog' },
      night: { label: 'Moonlit Night', shortLabel: 'Night' },
      storm: { label: 'Thunderstorm', shortLabel: 'Storm' },
    },
    hotspots: {
      pillars: {
        title: 'Sixteen Stone Pillars',
        subtitle: 'Three-sided limestone colonnade',
        description:
          'Rebuilt in masonry soon after 1303 (traditionally linked to Enguerrand de Marigny) and renewed in the 15th century, Montfaucon comprised 16 massive rough-hewn limestone pillars rising roughly 10 meters high along three sides of the platform. Ironically, both Marigny (1315) and Rémy (1328) were hanged here themselves.',
        dimensions: '16 pillars · ~10 m tall · 3 tiers',
      },
      beams: {
        title: 'Oak Crossbeams & Iron Chains',
        subtitle: 'Three-tier timber gallows frame',
        description:
          'Heavy braced oak crossbeams spanned between the stone piers across three stacked tiers, forming up to 45 bays. Wrought-iron chains and hooks could suspend 45 to 60 bodies simultaneously—including disgraced ministers such as Semblançay, Montagu, and Admiral Coligny—reached by long wooden executioner ladders.',
        dimensions: '45 bays · oak timber & wrought iron',
      },
      podium: {
        title: 'Stone Podium & Charnel Vault',
        subtitle: 'Subterranean ossuary pit (charnier)',
        description:
          'The thick masonry base (about 14 × 10–12 m and 4.6 m tall) with a projecting plinth course and cornice protected the platform from animals and interference. On its west side, towards the northern end, a huge pointed arch filled with dressed stone holds a small oak “emptying door” (porte de vidange, D on Viollet-le-Duc’s plan), with a scatter of bones at its threshold. Beneath the platform, at the centre of the mass, lay the cellar B (Sauval’s “cave” where bodies stayed “until the skeleton was entirely destroyed”); bodies and debris were thrown in through the orifice C in the platform floor. The cellar’s interior form (vault, ribs) is a reconstruction: the plan shows it only as a dotted outline.',
        dimensions: '14 × 12 m · podium height 4.6 m',
      },
      stairs: {
        title: 'Open Staircase & Newel Piers',
        subtitle: 'Straight climb cut into the open fourth facade',
        description:
          'A straight 3.2 m slot was cut through the masonry of the open fourth side of the podium. Twenty monolithic stone steps climbed through it to the paved terrace, flanked outside by two high parapets with stone copings ending in square newel piers with moulded caps, exactly as shown in Viollet-le-Duc’s section and plan.',
        dimensions: '20 stone steps · 2 coped parapets with newels',
      },
      cross: {
        title: 'Roadside Stone Cross',
        subtitle: 'At the foot of the mound on the road to Meaux',
        description:
          'At the fork of the royal road leading from Paris toward Meaux stood a Gothic limestone wayside cross atop a stepped pedestal. Here, a priest heard the final confession of condemned prisoners before they ascended the dirt track to the summit of Montfaucon.',
        dimensions: 'Gothic wayside cross · limestone',
      },
      paris: {
        title: 'Panorama of Medieval Paris',
        subtitle: 'Wall of Charles V & Notre-Dame Cathedral',
        description:
          'The Butte de Montfaucon rose northeast of the Wall of Charles V—around 150 meters from modern Place du Colonel-Fabien in Paris’s 10th arrondissement. From the hilltop stretched a sweeping view of Paris’s fortified towers and the twin towers and spire of Notre-Dame, while the gallows itself loomed visibly over the approach to the capital.',
        dimensions: 'Northeast outskirts · ~1.5 km from city walls',
      },
      'saint-louis': {
        title: 'Hôpital Saint-Louis',
        subtitle: 'Founded by Henry IV in 1607–1612',
        description:
          'The construction of Hôpital Saint-Louis just south of the hill accelerated Montfaucon’s abandonment during the 17th century and its eventual demolition in 1760. Famous 17th-century panoramic engravings depict the mound and stone gallows looking directly across the hospital’s slate pavilions and walled gardens.',
        dimensions: '17th century · brick, limestone & slate roofs',
      },
      well: {
        title: 'Central Charnel Well',
        subtitle: 'Stone trapdoor (C) in the upper courtyard',
        description:
          'At the center of the paved upper platform sat a deep stone well shaft sealed by a heavy limestone slab and wrought-iron lifting ring, opening directly into the vaulted charnel vault (charnier) below. Remains were cast down this shaft whenever chains on the crossbeams were cleared for newly executed prisoners.',
        dimensions: 'Trapdoor 1.4 × 1.4 m · vault depth ~4.5 m',
      },
    },
    plates: {
      'viollet-section': {
        title: 'Cross-Section & Plan of Montfaucon (Plate 1)',
        source: 'Eugène Viollet-le-Duc, Dictionnaire raisonné de l’architecture française',
        year: '1854–1868',
        description:
          'Architectural section showing the three-tiered frame of 16 pillars, the entrance staircase (a), the pointed barrel vault of the charnel house, and the plan of the upper platform with central trapdoor (C) above the underground chamber (B).',
      },
      'viollet-perspective': {
        title: 'Perspective View from the Road (Plate 2)',
        source: 'Eugène Viollet-le-Duc, engraved by Badoureau',
        year: '1854–1868',
        description:
          'Classic hilltop perspective: the monumental masonry podium, three tiers of oak crossbeams, the dirt road to Meaux, the wayside stone cross, and the silhouette of Paris’s walls on the horizon.',
      },
      'front-gate': {
        title: 'Main Arched Entrance & Staircase',
        source: 'Firmin Maillard, Le gibet de Montfaucon (Paris, 1863), engraving by Lacoste jeune',
        year: '1863',
        description:
          'View facing the open fourth facade: massive opened double oak doors set inside a stone arch, stone steps climbing to the terrace, and the roadside cross on the lower slope.',
      },
      'fouquet-chroniques': {
        title: 'Montfaucon in Jean Fouquet’s miniature',
        source: 'Jean Fouquet, Grandes Chroniques de France (BnF, Français 6465, fol. 236)',
        year: 'c. 1455–1460',
        description:
          'Detail of the miniature of the execution of the Amalricians: the gibbet on its mound between the towers of Paris. A low stone base, massive pillars with pointed caps and two tiers of beams with hanged bodies. The oldest detailed depiction of the stone Montfaucon.',
      },
      'chastillon-1608': {
        title: 'Montfaucon in the view of the Hôpital Saint-Louis',
        source: 'Claude Chastillon, engraved view of the Hôpital Saint-Louis',
        year: '1608',
        description:
          'The upper left corner of the large engraving: the gibbet on the hilltop seen from the hospital side. It shows two tiers of beams, a low base with a small arched door, a winding path and a tall cross on the slope to the left. Drawn while the structure still stood.',
      },
      'vassalieu-1609': {
        title: '“Mont Foucon” on Vassalieu’s plan',
        source: 'Vassalieu’s plan of Paris (detail)',
        year: '1609',
        description:
          'The mound and gibbet north-east of Saint-Laurent church and the “Maison des pestiférés”, the site of the future Hôpital Saint-Louis. The gibbet is drawn as a schematic lattice tower, with a cross beside the path and two small gallows.',
      },
      'recon-overcast': {
        title: 'Render of the project’s 3D model',
        source: 'Screenshot of the interactive model (Engraving view)',
        year: '2026',
        description:
          'A frame from the interactive 3D model: a U-shaped colonnade of 16 pillars in three tiers on a stone podium, the open stair with parapets on the entrance side, the wayside cross and villages beyond the hill. The model follows Viollet-le-Duc’s plan and section; this is an illustration made for the project, not a historical source.',
      },
      'paris-plaque': {
        title: '“Histoire de Paris” Commemorative Plaque',
        source: 'Paris, 10th Arrondissement (rue de la Grange-aux-Belles)',
        year: 'Modern',
        description:
          'Historic City of Paris marker standing near the site of Montfaucon. It recalls Louis IX, Pierre de La Brosse (1276/1278), Pierre Rémy (1335), the 1760 demolition, and the 1954 discovery of two pillar bases and human bones.',
      },
    },
  },

  fr: {
    documentTitle: 'Gibet de Montfaucon — Panorama 3D interactif',
    freeView: {
      title: 'Vue libre',
      desktop: 'Souris : regarder autour. W A S D ou flèches : avancer. R / F : monter et descendre. Maj : plus vite. Molette : avant / arrière. Échap : quitter. Limites : pas plus de 88 m de la colline, jamais sous le sol, jamais à travers le bâtiment (survol du toit possible).',
      touch: 'Un doigt : regarder autour. Deux doigts : glisser pour aller de côté et monter / descendre, pincer pour avancer / reculer. Limites : pas plus de 88 m de la colline, jamais sous le sol, jamais à travers le bâtiment (survol du toit possible).',
    },
    easterEgg: { title: 'Vous avez trouvé le moine', text: 'L’easter egg de l’auteur. Il se tient sur la plate-forme, près de l’escalier, et veille en silence sur le gibet.' },
    canvasAriaLabel: 'Panorama 3D interactif du gibet de Montfaucon',
    header: {
      title: 'Gibet de Montfaucon',
      subtitle: 'Fourches patibulaires royales',
      years: 'v. 1303–1760',
      location: 'Paris',
      hotspotsButton: 'Repères',
      hotspotsTooltip: 'Afficher ou masquer les repères architecturaux sur la scène 3D',
      archiveButton: 'Archives & Histoire',
      languageLabel: 'Choisir la langue',
      githubLabel: 'GitHub',
      githubTooltip: 'Ouvrir le dépôt du projet sur GitHub',
    },
    dock: {
      showPanel: 'Commandes',
      hidePanel: 'Masquer',
      toggleTooltip: 'Afficher ou masquer la barre de commandes (touche H)',
      cutaway: 'Coupe',
      cutawayTooltip: 'Révéler le caveau voûté (charnier) à l’intérieur du massif de pierre',
      freeView: 'Vue libre',
      freeViewTooltip: 'Caméra libre : marcher et voler au-dessus de la colline, avec des limites (Échap pour quitter)',
      autoOrbit: 'Orbite',
      autoOrbitTooltip: 'Rotation panoramique lente autour du monument',
      birds: 'Oiseaux',
      birdsTooltip: 'Afficher ou masquer les corbeaux en vol et perchés',
      figures: 'Pendus',
      figuresTooltip: 'Afficher ou masquer les silhouettes historiques dans les travées du gibet',
      windLabel: 'Force du vent',
      windTooltip: 'Intensité du vent sur la butte',
      timeLabel: 'Heure du jour',
      timeTooltip: "Heure du jour : nuit, aube, jour, crépuscule",
      audioOnTooltip: 'Couper les sons ambiants du vent et des corbeaux',
      audioOffTooltip: 'Activer l’ambiance sonore du vent et des corbeaux',
      audioAriaLabel: 'Activer ou couper le son ambiant',
    },
    hotspotCard: {
      closeAria: 'Fermer la notice',
    },
    webglFallback: {
      imageAlt: 'Rendu du modèle 3D du gibet de Montfaucon : colonnade en U et son escalier',
      title: 'WebGL est indisponible dans ce navigateur',
      description:
        'Activez l’accélération matérielle WebGL pour explorer le panorama 3D interactif du gibet de Montfaucon.',
    },
    archiveModal: {
      title: 'Gibet de Montfaucon — Planches et chronique historique',
      subtitle:
        'Restitution d’après les relevés d’Eugène Viollet-le-Duc, les récits d’Henri Sauval et Wikipédia',
      closeAria: 'Fermer les archives',
      tabPlates: 'Planches et gravures',
      tabHistory: 'Histoire et chronique',
      plateCounterPrefix: 'Planche',
      selectPlateLabel: 'Choisir un document',
      historyLead:
        'Le gibet de Montfaucon était le plus grand et le plus célèbre ensemble de fourches patibulaires des rois de France. Érigé sur une butte au nord-est de Paris — à environ 150 mètres de l’actuelle place du Colonel-Fabien dans le 10e arrondissement — ce monumental édifice de pierre et de bois servait à l’exécution et à l’exposition prolongée des condamnés.',
      specsTitle: 'Caractéristiques architecturales (Sauval et Viollet-le-Duc)',
      specs: [
        { label: 'Massif de base', value: 'env. 14 × 10 m (environ 7 × 6 toises d’après les descriptions) ; 14,4 × 12,4 m dans le modèle' },
        { label: 'Hauteur du soubassement', value: '4 à 6 m selon les sources (4,6 m dans le modèle)' },
        { label: 'Piliers de pierre', value: '16 piliers de pierre brute (~10 m de haut)' },
        { label: 'Hauteur totale', value: 'jusqu’à 15–16 m au sommet de la butte' },
        { label: 'Capacité', value: '45 à 60 corps exposés sur 3 étages' },
        { label: 'Caveau-ossuaire (B)', value: 'Voûte en berceau brisé dans le massif (portée ~5,4 m)' },
        { label: 'Puits-trappe (C)', value: 'Trappe centrale en pierre (~1,4 × 1,4 m) sur la terrasse' },
        { label: 'Accès et grille', value: 'Grande arcade brisée à petite porte de vidange en chêne (D) + escalier ouvert à parapets et piliers (a)' },
        { label: 'Emplacement', value: 'Butte de Montfaucon, route de Meaux (10e arr.)' },
      ],
      timelineTitle: 'Repères chronologiques',
      timeline: [
        {
          year: 'XIe–XIIIe s.',
          title: 'Les premières fourches en bois',
          detail:
            'Sur la butte dont le nom viendrait peut-être d’un comte Falco ou Fulco s’élèvent dès le XIe siècle des fourches patibulaires en bois. Sous Saint Louis et Philippe III le Hardi, le lieu s’impose comme le grand gibet royal de Paris.',
        },
        {
          year: 'après 1303 · 1416',
          title: 'Monument de pierre et portique à 16 piliers',
          detail:
            'Un monument de pierre apparaît peu après 1303 ; la tradition en attribue la reconstruction à Enguerrand de Marigny, attribution peut-être romancée. Le portique à 16 piliers est rattaché à la reconstruction de 1416 ; en 1425, une petite enceinte est restaurée et l’ensemble blanchi à la chaux. Par une tragique ironie, Marigny y est lui-même pendu le 30 avril 1315.',
        },
        {
          year: '1328',
          title: 'Exécution de Pierre Rémy',
          detail:
            'Le trésorier des finances Pierre Rémy, sous Charles IV le Bel, est pendu à Montfaucon en mai 1328. La tradition selon laquelle il aurait auparavant fait réparer le gibet n’est pas solidement attestée.',
        },
        {
          year: '1607–1629',
          title: 'Hôpital Saint-Louis et déclin',
          detail:
            'La fondation de l’hôpital Saint-Louis par Henri IV et l’extension des faubourgs entraînent l’abandon progressif des exécutions sous Louis XIII ; l’édifice tombe peu à peu en ruine.',
        },
        {
          year: '1760',
          title: 'Démolition définitive',
          detail:
            'Les vestiges du gibet de Montfaucon sont définitivement abattus en 1760 face à l’urbanisation croissante des anciens faubourgs parisiens.',
        },
        {
          year: '1954',
          title: 'Découverte archéologique',
          detail:
            'En 1954, la construction d’un garage au 53 rue de la Grange-aux-Belles (10e arrondissement) met au jour les restes de piliers évoquant un gibet, d’un pavage et des ossements de femme. Deux plaques « Histoire de Paris » rappellent le gibet — rue de Meaux et à l’angle des rues de la Grange-aux-Belles et des Écluses-Saint-Martin.',
        },
      ],
      notableTitle: 'Personnages célèbres suppliciés ou exposés',
      notableFigures: [
        { year: '1278', name: 'Pierre de La Brosse', role: 'Grand chambellan et favori de Philippe III le Hardi' },
        { year: '1315', name: 'Enguerrand de Marigny', role: 'Chambellan et coadjuteur de Philippe IV le Bel' },
        { year: '1328', name: 'Pierre Rémy', role: 'Surintendant des finances de Charles IV le Bel, seigneur de Montigny' },
        { year: '1409', name: 'Jean de Montagu', role: 'Grand maître de France sous Charles VI (décapité aux Halles, corps exposé à Montfaucon)' },
        { year: '1484', name: 'Olivier le Daim', role: 'Barbier et familier de Louis XI' },
        { year: '1527', name: 'Jacques de Beaune de Semblançay', role: 'Surintendant des finances de François Ier' },
        { year: '1572', name: 'Amiral Gaspard de Coligny', role: 'Dépouille exposée après la Saint-Barthélemy' },
      ],
      literatureTitle: 'Postérité littéraire',
      literatureText:
        'Le gibet de Montfaucon et son charnier souterrain inspirent la fin tragique de Notre-Dame de Paris de Victor Hugo (1831), où Quasimodo vient mourir en enlaçant la dépouille de la Esmeralda, tandis que « La Repeue faicte auprès de Montfaulcon », attribuée à François Villon, l’évoque aussi.',
      sourcesTitle: 'Sources et comparaison avec le modèle',
      sources: [
        {
          ref: 'Jean Fouquet, Grandes Chroniques de France, vers 1455–1460 (BnF, Français 6465, fol. 236)',
          note:
            'La plus ancienne représentation détaillée. Un soubassement bas, des piliers à chaperons pointus et deux étages de poutres, à mi-hauteur et au sommet. Des piliers occupent aussi le côté proche, au lieu de former un U. Le modèle a trois étages et un côté ouvert.',
          url: 'https://gallica.bnf.fr/ark:/12148/btv1b10538041t/f521',
        },
        {
          ref: 'Claude Chastillon, vue de l’hôpital Saint-Louis, 1608',
          note:
            'Dessinée quand le gibet était encore debout. Du côté de l’hôpital, on voit une longue file d’environ six piliers, deux étages de poutres, un soubassement bas percé d’une petite porte en arc, un sentier qui en descend et une croix sur la pente. Les six piliers de ce côté correspondent au mur du fond du modèle ; le nombre d’étages et la place de la porte, non.',
          url: 'https://commons.wikimedia.org/wiki/File:HopitalstLouis1608.jpg',
        },
        {
          ref: 'Plan de Paris de Vassalieu, 1609',
          note:
            'Un signe schématique : une haute tour à claire-voie sur la butte « Mont Foucon », une croix près du sentier et deux petites potences. On ne peut pas y lire de proportions ; la croix près de la montée s’accorde avec le modèle.',
          url: 'https://commons.wikimedia.org/wiki/File:Montfaucon-in-medieval-period-800x1032.jpg',
        },
        {
          ref: 'Henri Sauval, Histoire et recherches des antiquités de la ville de Paris, 1724 (rapporté par F. Maillard, 1863)',
          note:
            'Massif haut de 2 à 3 toises, long de 6 à 7 et large de 5 à 6 (environ 4–6 × 12–14 × 10–12 m), en 10 ou 12 assises ; 16 piliers carrés de 32 ou 33 pieds ; des poutres « à moitié de leur hauteur et à leur sommet », soit deux étages ; une rampe fermée par une porte solide et une cave au milieu. Le modèle mesure 14,4 × 12,4 × 4,6 m, avec des piliers de 9,8 m : un peu au-dessus de la borne haute en plan, un peu court pour les piliers.',
          url: 'https://www.gutenberg.org/ebooks/62106',
        },
        {
          ref: 'Firmin Maillard, Le gibet de Montfaucon, Paris, 1863 — gravure de Lacoste jeune',
          note:
            'Source de la gravure de l’entrée en arc et de l’escalier (planche 3 de ces archives). Elle montre aussi deux étages de poutres ; le portail au-dessus de l’escalier du modèle la suit.',
          url: 'https://gallica.bnf.fr/ark:/12148/bpt6k6465798h/f12',
        },
        {
          ref: 'Eugène Viollet-le-Duc, Dictionnaire raisonné de l’architecture française, t. 5, 1861',
          note:
            'La base du modèle : plan, coupe et vue depuis le chemin. Viollet-le-Duc a déduit les trois étages de poutres, sans les tirer d’une image ; les sources antérieures en montrent deux. C’est le principal écart entre le modèle et elles.',
          url: 'https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle/Fourches_patibulaires',
        },
      ],
      wikiNote:
        'D’après Wikipédia, le Dictionnaire raisonné d’E. Viollet-le-Duc, Sauval (rapporté par F. Maillard) et des représentations des XVe–XVIIe siècles.',
    },
    cameras: {
      panorama: { label: 'Panorama de la butte', shortLabel: 'Panorama' },
      engraving: { label: 'Vue du côté de l’hôpital Saint-Louis (en hauteur, depuis le sud-est)', shortLabel: 'Hôpital' },
      entrance: { label: 'Escalier et massif', shortLabel: 'Entrée' },
      vault: { label: 'Coupe du massif et caveau', shortLabel: 'Caveau' },
      parisView: { label: 'Vue sur le Paris médiéval', shortLabel: 'Paris' },
      aerial: { label: 'Vol de corbeau (plan)', shortLabel: 'Vue aérienne' },
      roadWalk: { label: 'Route de Paris à Meaux', shortLabel: 'Route' },
    },
    atmospheres: {
      overcast: { label: 'Ciel couvert', shortLabel: 'Couvert' },
      dusk: { label: 'Crépuscule pourpre', shortLabel: 'Crépuscule' },
      fog: { label: 'Brouillard matinal', shortLabel: 'Brouillard' },
      night: { label: 'Nuit de lune', shortLabel: 'Nuit' },
      storm: { label: 'Orage', shortLabel: 'Orage' },
    },
    hotspots: {
      pillars: {
        title: 'Les seize piliers de pierre',
        subtitle: 'Colonnade en U sur trois étages',
        description:
          'Reconstruit en pierre de taille peu après 1303 (traditionnellement attribué à Enguerrand de Marigny) puis renouvelé au XVe siècle, Montfaucon comptait 16 massifs piliers de calcaire d’environ 10 mètres de hauteur sur trois côtés de la plateforme. Par une ironie célèbre, Marigny (1315) comme Rémy (1328) y furent eux-mêmes pendus.',
        dimensions: '16 piliers · hauteur ~10 m · 3 étages',
      },
      beams: {
        title: 'Traverses de chêne et chaînes',
        subtitle: 'Charpente patibulaire à trois niveaux',
        description:
          'D’épaisses poutres de chêne contreventées reliaient les piliers sur trois niveaux, formant jusqu’à 45 compartiments. Les chaînes et crochets de fer forgé permettaient d’exposer simultanément de 45 à 60 suppliciés — parmi lesquels Semblançay, Montagu ou l’amiral de Coligny — à l’aide de longues échelles de bois.',
        dimensions: '45 travées · chêne et fer forgé',
      },
      podium: {
        title: 'Massif de pierre et caveau-charnier',
        subtitle: 'Fosse sépulcrale souterraine',
        description:
          'L’épais massif maçonné (env. 14 × 10–12 m pour 4,6 m de haut), souligné d’un socle saillant et d’une corniche, protégeait l’esplanade des bêtes et des intrusions. À l’ouest, vers l’extrémité nord, une grande arcade brisée remplie de pierre de taille abrite une petite porte de chêne, la « porte de vidange » (repère D chez Viollet-le-Duc), avec quelques ossements au seuil. Sous la plate-forme, au milieu du massif, se trouvait le caveau B (la « cave » de Sauval où les corps restaient « jusqu’à destruction entière du squelette ») ; on y jetait corps et débris par l’orifice C du sol. L’aspect intérieur (voûte, nervures) est une restitution : le plan ne le montre qu’en pointillé.',
        dimensions: '14 × 12 m · hauteur du massif 4,6 m',
      },
      stairs: {
        title: 'Escalier ouvert et piliers',
        subtitle: 'Montée droite dans l’entaille du quatrième côté',
        description:
          'Une large entaille droite de 3,2 m était pratiquée dans la maçonnerie du quatrième côté du massif. Vingt marches monolithiques de pierre y montaient vers la terrasse dallée, encadrées à l’extérieur par deux hauts parapets à couvrement de pierre se terminant par des piliers carrés à chapeau mouluré, conformément à la coupe et au plan de Viollet-le-Duc.',
        dimensions: '20 marches de pierre · 2 parapets à piliers',
      },
      cross: {
        title: 'Croix de chemin en pierre',
        subtitle: 'Au pied de la butte, sur la route de Meaux',
        description:
          'Au pied de la colline, près de la route royale menant de Paris à Meaux (faubourg Saint-Martin), se dressait une croix gothique en calcaire sur un socle à degrés. Les condamnés y recevaient une dernière confession avant de gravir le chemin vers la butte de Montfaucon.',
        dimensions: 'Croix gothique · pierre calcaire',
      },
      paris: {
        title: 'Panorama du Paris médiéval',
        subtitle: 'Enceinte de Charles V et Notre-Dame de Paris',
        description:
          'La butte de Montfaucon dominait le nord-est de l’enceinte de Charles V — à environ 150 mètres de l’actuelle place du Colonel-Fabien (10e arrondissement). On y embrassait les tours fortifiées de Paris et les tours jumelles de Notre-Dame surmontées de sa flèche, tandis que la silhouette du gibet se découpait à des lieues à la ronde.',
        dimensions: 'Faubourg nord-est · env. 1,5 km des remparts',
      },
      'saint-louis': {
        title: 'Hôpital Saint-Louis',
        subtitle: 'Fondé par Henri IV en 1607–1612',
        description:
          'L’édification de l’hôpital Saint-Louis au pied de la butte précipita le déclin du gibet sous Louis XIII puis sa démolition définitive en 1760. Les célèbres gravures panoramiques du XVIIe siècle représentent précisément la butte de Montfaucon vue par-dessus les pavillons d’ardoise et les murs de jardins de l’hôpital.',
        dimensions: 'XVIIe siècle · brique, pierre et ardoise',
      },
      well: {
        title: 'Puits central du charnier',
        subtitle: 'Trappe de pierre (C) sur la plateforme supérieure',
        description:
          'Au centre de la terrasse pavée s’ouvrait un profond puits maçonné fermé par une lourde dalle de calcaire munie d’un anneau de fer forgé, plongeant directement dans le caveau voûté (charnier). On y précipitait les ossements lorsque les chaînes des traverses devaient être libérées pour de nouveaux suppliciés.',
        dimensions: 'Trappe 1,4 × 1,4 m · profondeur ~4,5 m',
      },
    },
    plates: {
      'viollet-section': {
        title: 'Coupe et plan du gibet de Montfaucon (planche 1)',
        source: 'Eugène Viollet-le-Duc, Dictionnaire raisonné de l’architecture française',
        year: '1854–1868',
        description:
          'La coupe architecturale détaille la structure à trois étages de 16 piliers, l’escalier d’accès (a), la voûte brisée du caveau-charnier et le plan de la plateforme avec sa trappe centrale (C) au-dessus de la salle souterraine (B).',
      },
      'viollet-perspective': {
        title: 'Vue perspective depuis la route (planche 2)',
        source: 'Eugène Viollet-le-Duc, gravure de Badoureau',
        year: '1854–1868',
        description:
          'Perspective classique depuis la butte : massif de pierre, trois niveaux de traverses en chêne, chemin de terre, croix de pierre et silhouette des remparts de Paris à l’horizon.',
      },
      'front-gate': {
        title: 'Entrée principale en arc et escalier',
        source: 'Firmin Maillard, Le gibet de Montfaucon (Paris, 1863), gravure de Lacoste jeune',
        year: '1863',
        description:
          'Vue du quatrième côté ouvert : lourdes portes de chêne ouvertes sous un arc de pierre, marches montant vers l’esplanade et croix de chemin en contrebas.',
      },
      'fouquet-chroniques': {
        title: 'Montfaucon dans la miniature de Jean Fouquet',
        source: 'Jean Fouquet, Grandes Chroniques de France (BnF, Français 6465, fol. 236)',
        year: 'vers 1455–1460',
        description:
          'Détail de la miniature du supplice des Amauriciens : le gibet sur sa butte, entre les tours de Paris. Un soubassement de pierre bas, des piliers massifs à chaperons pointus et deux étages de poutres chargés de pendus. La plus ancienne représentation détaillée du Montfaucon de pierre.',
      },
      'chastillon-1608': {
        title: 'Montfaucon dans la vue de l’hôpital Saint-Louis',
        source: 'Claude Chastillon, vue gravée de l’hôpital Saint-Louis',
        year: '1608',
        description:
          'Angle supérieur gauche de la grande gravure : le gibet au sommet de la butte, vu du côté de l’hôpital. On y voit deux étages de poutres, un soubassement bas percé d’une petite porte en arc, un sentier sinueux et une haute croix sur la pente à gauche. Dessiné quand l’édifice était encore debout.',
      },
      'vassalieu-1609': {
        title: '« Mont Foucon » sur le plan de Vassalieu',
        source: 'Plan de Paris de Vassalieu (détail)',
        year: '1609',
        description:
          'La butte et le gibet au nord-est de l’église Saint-Laurent et de la « Maison des pestiférés », site du futur hôpital Saint-Louis. Le gibet est figuré par une tour à claire-voie schématique, avec une croix près du sentier et deux petites potences.',
      },
      'recon-overcast': {
        title: 'Rendu du modèle 3D du projet',
        source: 'Capture du modèle interactif (vue « Gravure »)',
        year: '2026',
        description:
          'Image du modèle 3D interactif : colonnade en U de 16 piliers sur trois niveaux au-dessus d’un massif de pierre, escalier ouvert à parapets du côté de l’entrée, croix de chemin et villages derrière la butte. Le modèle suit le plan et la coupe de Viollet-le-Duc ; c’est une illustration du projet, non une source historique.',
      },
      'paris-plaque': {
        title: 'Panneau commémoratif « Histoire de Paris »',
        source: 'Paris, 10e arrondissement (rue de la Grange-aux-Belles)',
        year: 'Époque contemporaine',
        description:
          'Panneau historique marquant l’ancien emplacement du gibet. Il évoque Saint Louis, Pierre de La Brosse (1276/1278), Pierre Rémy (1335), l’abattage en 1760 et la mise au jour de vestiges de deux piliers et d’ossements en 1954.',
      },
    },
  },
};

const STORAGE_KEY = 'montfaucon_lang';

export function getInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'ru';
  try {
    // Language in the path (/en/, /fr/) wins: it is what search engines and shared links point to.
    const pathLang = window.location.pathname.split('/').filter(Boolean)[0];
    if (pathLang === 'en' || pathLang === 'fr') return pathLang;
    const params = new URLSearchParams(window.location.search);
    const urlLang = params.get('lang');
    if (urlLang === 'ru' || urlLang === 'en' || urlLang === 'fr') {
      return urlLang;
    }
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'ru' || saved === 'en' || saved === 'fr') {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted iframes
  }
  return 'ru';
}

export function saveLanguage(lang: Language): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}
