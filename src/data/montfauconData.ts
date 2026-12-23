export type AtmosphereId = 'overcast' | 'dusk' | 'fog' | 'night' | 'storm';

export type CameraPresetId =
  | 'panorama'
  | 'engraving'
  | 'entrance'
  | 'vault'
  | 'parisView'
  | 'aerial'
  | 'roadWalk';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  shortLabel: string;
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
  suggestCutaway?: boolean;
}

export interface AtmospherePreset {
  id: AtmosphereId;
  label: string;
  skyZenith: string;
  skyHorizon: string;
  cloudDark: string;
  cloudLight: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  exposure: number;
  torchIntensity: number;
  sunGlowColor: string;
  sunGlowStrength: number;
  /** Screen-space sun shaft strength (0 disables the volumetric light pass). */
  godRayIntensity: number;
  /** Linear luminance threshold above which sky pixels feed the sun shafts. */
  godRayThreshold: number;
  /** 0..1 drizzle intensity (GPU rain streaks); 0 disables the rain draw call. */
  rainIntensity: number;
  /** 0..1 darkening of terrain under drifting cloud shadows. */
  cloudShadow: number;
  /** 0..1 thunderstorm intensity: scales lightning frequency (0 = no lightning). */
  lightning: number;
}

export interface ArchitecturalHotspot {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  description: string;
  dimensions?: string;
  worldPos: [number, number, number];
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  requiresCutaway?: boolean;
}

export interface ArchivalPlate {
  id: string;
  title: string;
  source: string;
  year: string;
  description: string;
  imagePath: string;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'panorama',
    label: 'Панорама холма',
    shortLabel: 'Панорама',
    position: [-11.5, 2.2, -28.0],
    target: [0.5, 6.8, 0.3],
    fov: 44,
    suggestCutaway: false,
  },
  {
    id: 'engraving',
    label: 'Вид со стороны госпиталя Сен-Луи (с юго-востока, сверху)',
    shortLabel: 'С госпиталя',
    position: [36.0, 10.0, 24.0],
    target: [0.0, 4.8, 0.0],
    fov: 42,
    suggestCutaway: false,
  },
  {
    id: 'entrance',
    label: 'Лестница и цоколь',
    shortLabel: 'Вход',
    position: [-5.2, 4.4, -21.5],
    target: [0, 3.6, -5.6],
    fov: 45,
    suggestCutaway: false,
  },
  {
    id: 'vault',
    label: 'Разрез цоколя и склеп',
    shortLabel: 'Склеп',
    position: [15.2, 4.6, -5.8],
    target: [-0.2, 2.5, 0.5],
    fov: 44,
    suggestCutaway: true,
  },
  {
    id: 'parisView',
    label: 'Вид на средневековый Париж',
    shortLabel: 'На Париж',
    position: [26.0, 6.5, 14.0],
    // Orbit controls keep the target within 92 m, so aim 80 m ahead along the line to Notre-Dame
    target: [14.4, 7.2, 93.0],
    fov: 40,
    suggestCutaway: false,
  },
  {
    id: 'aerial',
    label: 'Полёт ворона (план)',
    shortLabel: 'Сверху',
    position: [22.0, 30.0, 23.0],
    target: [0, 4.5, 0],
    fov: 46,
    suggestCutaway: false,
  },
  {
    id: 'roadWalk',
    label: 'Дорога из Парижа в Мо',
    shortLabel: 'Дорога',
    position: [-21.0, -3.6, 31.0],
    target: [0.0, 4.6, 0.0],
    fov: 48,
    suggestCutaway: false,
  },
];

export const ATMOSPHERE_PRESETS: Record<AtmosphereId, AtmospherePreset> = {
  overcast: {
    id: 'overcast',
    label: 'Пасмурный день',
    skyZenith: '#7e8993',
    skyHorizon: '#dcdfe1',
    cloudDark: '#586470',
    cloudLight: '#f0f1f2',
    fogColor: '#d2d6d9',
    fogDensity: 0.0062,
    sunColor: '#f3eee3',
    sunIntensity: 1.9,
    sunPosition: [30, 44, -24],
    hemiSky: '#d5dde4',
    hemiGround: '#5f5b52',
    hemiIntensity: 1.35,
    rimColor: '#c2ccd4',
    rimIntensity: 0.4,
    exposure: 0.92,
    torchIntensity: 0,
    sunGlowColor: '#fffaf1',
    sunGlowStrength: 0.1,
    godRayIntensity: 0.12,
    godRayThreshold: 0.5,
    rainIntensity: 0,
    cloudShadow: 0.1,
    lightning: 0,
  },
  dusk: {
    id: 'dusk',
    label: 'Багровый закат',
    skyZenith: '#2b2838',
    skyHorizon: '#c97852',
    cloudDark: '#3f2e3a',
    cloudLight: '#e59a64',
    fogColor: '#9b6b56',
    fogDensity: 0.0074,
    sunColor: '#ff9b5e',
    sunIntensity: 2.45,
    sunPosition: [68, 16, 46],
    hemiSky: '#8c6977',
    hemiGround: '#2f251e',
    hemiIntensity: 0.78,
    rimColor: '#e88b5a',
    rimIntensity: 0.85,
    exposure: 1.04,
    torchIntensity: 2.6,
    sunGlowColor: '#ffad69',
    sunGlowStrength: 0.72,
    godRayIntensity: 0.4,
    godRayThreshold: 0.34,
    rainIntensity: 0,
    cloudShadow: 0.22,
    lightning: 0,
  },
  fog: {
    id: 'fog',
    label: 'Утренний туман',
    skyZenith: '#939da5',
    skyHorizon: '#d6dce0',
    cloudDark: '#879199',
    cloudLight: '#e8edf0',
    fogColor: '#cfd6db',
    fogDensity: 0.0145,
    sunColor: '#eef2f5',
    sunIntensity: 1.35,
    sunPosition: [-36, 34, 44],
    hemiSky: '#dbe3e8',
    hemiGround: '#595950',
    hemiIntensity: 1.15,
    rimColor: '#bccbd8',
    rimIntensity: 0.4,
    exposure: 1.06,
    torchIntensity: 0.5,
    sunGlowColor: '#f2f6f9',
    sunGlowStrength: 0.18,
    godRayIntensity: 0.65,
    godRayThreshold: 0.44,
    rainIntensity: 0.55,
    cloudShadow: 0,
    lightning: 0,
  },
  night: {
    id: 'night',
    label: 'Лунная ночь',
    skyZenith: '#0a0e18',
    skyHorizon: '#232e42',
    cloudDark: '#101624',
    cloudLight: '#364663',
    fogColor: '#1b2434',
    fogDensity: 0.0085,
    sunColor: '#9fb8e0',
    sunIntensity: 1.05,
    sunPosition: [-46, 42, -32],
    hemiSky: '#2e4163',
    hemiGround: '#141519',
    hemiIntensity: 0.52,
    rimColor: '#6d8bbd',
    rimIntensity: 0.55,
    exposure: 1.02,
    torchIntensity: 5.5,
    sunGlowColor: '#cadcf7',
    sunGlowStrength: 0.42,
    godRayIntensity: 0.2,
    godRayThreshold: 0.07,
    rainIntensity: 0,
    cloudShadow: 0,
    lightning: 0,
  },
  storm: {
    id: 'storm',
    label: 'Гроза',
    skyZenith: '#2a3037',
    skyHorizon: '#6c767e',
    cloudDark: '#252b32',
    cloudLight: '#86929c',
    fogColor: '#68727a',
    fogDensity: 0.0115,
    sunColor: '#a9b6c3',
    sunIntensity: 0.7,
    sunPosition: [30, 30, -24],
    hemiSky: '#8896a2',
    hemiGround: '#3a3935',
    hemiIntensity: 0.85,
    rimColor: '#7b8c9c',
    rimIntensity: 0.3,
    exposure: 1.0,
    torchIntensity: 1.6,
    sunGlowColor: '#cdd7df',
    sunGlowStrength: 0.04,
    godRayIntensity: 0,
    godRayThreshold: 0.5,
    rainIntensity: 1,
    cloudShadow: 0,
    lightning: 1,
  },
};

export const ARCHITECTURAL_HOTSPOTS: ArchitecturalHotspot[] = [
  {
    id: 'pillars',
    index: 1,
    title: 'Шестнадцать каменных столбов',
    subtitle: 'П-образная колоннада в три яруса',
    description:
      'Каменный Монфокон, возведённый вскоре после 1303 года и обновлённый в XV веке, насчитывал 16 массивных столбов из тёсаного известняка высотой около 10 метров, поставленных по трём сторонам платформы. Сам Пьер Реми был повешен здесь в 1328 году.',
    dimensions: '16 столбов · высота ~9,8 м · 3 яруса',
    worldPos: [6.3, 11.2, 5.3],
    cameraPos: [19.0, 10.2, 19.0],
    cameraTarget: [2.0, 8.4, 3.5],
  },
  {
    id: 'beams',
    index: 2,
    title: 'Дубовые перекладины и цепи',
    subtitle: 'Трёхъярусный деревянный каркас',
    description:
      'Между каменными столбами крепились толстые дубовые балки с подкосами в три яруса. К балкам на кованых железных цепях и крюках подвешивались одновременно до 45–60 казнённых; для подъёма на верхние ярусы использовались длинные приставные лестницы.',
    dimensions: '45 пролётов · дуб и кованое железо',
    worldPos: [0.0, 9.9, 5.65],
    cameraPos: [10.5, 10.0, 18.0],
    cameraTarget: [0.0, 9.0, 5.2],
  },
  {
    id: 'podium',
    index: 3,
    title: 'Каменный цоколь и сводчатый склеп',
    subtitle: 'Подземная костница (charnier)',
    description:
      'Монументальное основание высотой 4,6 метра с выступающим цокольным поясом и карнизом защищало сооружение от подкопов и зверей. С запада, ближе к северной части, в кладку врезана огромная стрельчатая арка, заполненная тёсаным камнем; в ней — небольшая дубовая «дверь для вычистки» (porte de vidange, D) склепа, у порога которой лежит россыпь костей; внутри находится стрельчатый каменный свод-костница и центральный люк в полу верхней площадки (C на плане Виолле-ле-Дюка).',
    dimensions: '14,4 × 12,4 м · высота цоколя 4,6 м',
    worldPos: [7.2, 2.1, 2.2],
    cameraPos: [15.2, 4.4, -5.8],
    cameraTarget: [4.0, 2.2, 2.2],
    requiresCutaway: true,
  },
  {
    id: 'stairs',
    index: 4,
    title: 'Ступени, парапеты и пилоны',
    subtitle: 'Открытый подъём в проёме четвёртого фасада',
    description:
      'На четвёртой, открытой стороне цоколя в кладку был врезан прямой проём шириной 3,2 метра. В нём поднимались 20 массивных каменных ступеней на мощёную площадку. Снаружи лестницу обрамляли два высоких парапета с козырьками, завершавшиеся у подножия квадратными пилонами с навершиями — как на разрезе и плане Виолле-ле-Дюка.',
    dimensions: '20 каменных ступеней · 2 парапета с пилонами · 3,2 м',
    worldPos: [0.0, 2.8, -9.4],
    cameraPos: [-5.6, 4.6, -20.5],
    cameraTarget: [0.0, 3.2, -5.8],
  },
  {
    id: 'cross',
    index: 5,
    title: 'Придорожный каменный крест',
    subtitle: 'У подножия холма на дороге в Мо',
    description:
      'У подножия холма, на развилке дороги из Парижа в Мо, стоял каменный готический крест на ступенчатом постаменте. Перед ним священник принимал последнюю исповедь осуждённых перед восхождением по тропе на вершину холма Монфокон.',
    dimensions: 'Готический крест · известняк',
    worldPos: [3.6, -1.2, 20.5],
    cameraPos: [12.0, -2.6, 29.0],
    cameraTarget: [3.6, -2.0, 20.5],
  },
  {
    id: 'paris',
    index: 6,
    title: 'Панорама средневекового Парижа',
    subtitle: 'Стены Карла V и Собор Парижской Богоматери',
    description:
      'Холм Монфокон возвышался к северо-востоку от средневековой городской стены (ныне район площади Полковника Фабьена в X округе). Отсюда открывалась панорама крепостных башен Парижа и двойных башен Нотр-Дам, а само сооружение было видно за многие километры.',
    dimensions: 'Северо-восточный пригород · ок. 1,5 км от стен',
    worldPos: [-14.0, 14.0, 287.0],
    cameraPos: [-10.0, 9.0, 16.0],
    cameraTarget: [-11.2, 9.5, 95.0],
  },
  {
    id: 'saint-louis',
    index: 7,
    title: 'Госпиталь Сен-Луи',
    subtitle: 'Построен при Генрихе IV в 1607–1612 гг.',
    description:
      'Сооружение госпиталя Сен-Луи в непосредственной близости от холма стало главной причиной упадка Монфокона в XVII веке. Знаменитые панорамные гравюры XVII столетия изображают холм и виселицу именно со стороны крыш и садовых стен госпиталя.',
    dimensions: 'XVII век · кирпич, известняк и аспидная кровля',
    worldPos: [72.0, -15.0, 132.0],
    cameraPos: [32.0, 10.0, 78.0],
    cameraTarget: [60.0, -10.0, 112.0],
  },
  {
    id: 'well',
    index: 8,
    title: 'Центральный колодец-костница',
    subtitle: 'Каменный люк (C) в полу верхней площадки',
    description:
      'В самом центре мощёной площадки находился глубокий каменный колодец-люк с тяжёлой плитой и кованым железным кольцом, ведущий прямо в сводчатый склеп-костницу (charnier). Сюда сбрасывали останки, когда цепи на балках освобождали для новых казнённых; колодец был настолько глубок, что в него вмещались сотни тел.',
    dimensions: 'Люк 1,4 × 1,4 м · глубина свода ~4,5 м',
    worldPos: [0.0, 4.9, 1.1],
    cameraPos: [-5.2, 9.8, -6.4],
    cameraTarget: [0.0, 4.7, 1.1],
  },
];

export const ARCHIVAL_PLATES: ArchivalPlate[] = [
  {
    id: 'viollet-section',
    title: 'Разрез и план Монфокона (лист 1)',
    source: 'Эжен Виолле-ле-Дюк, «Словарь французской архитектуры»',
    year: '1854–1868',
    description:
      'Архитектурный разрез показывает трёхъярусную конструкцию из 16 столбов, входную лестницу (a), стрельчатый свод склепа-костницы и план верхней площадки с люком (C) над подземной камерой (B).',
    imagePath: '/assets/aistudio/image_e290122c.png',
  },
  {
    id: 'viollet-perspective',
    title: 'Перспективный вид с дороги (лист 2)',
    source: 'Эжен Виолле-ле-Дюк, гравюра Бадуро',
    year: '1854–1868',
    description:
      'Классический ракурс с холма: монументальный каменный цоколь, три яруса перекладин, просёлочная дорога, придорожный каменный крест и очертания парижских стен на горизонте.',
    imagePath: '/assets/aistudio/image_c11429e1.png',
  },
  {
    id: 'front-gate',
    title: 'Парадный арочный вход и лестница',
    source: 'Фирмен Майяр, «Виселица Монфокон» (Париж, 1863), гравюра Lacoste jeune',
    year: '1863',
    description:
      'Вид со стороны открытого четвёртого фасада: массивные распахнутые дубовые ворота в каменной арке, ступени, ведущие на платформу, и придорожный крест на склоне.',
    imagePath: '/assets/aistudio/image_c2124ea6.png',
  },
  {
    id: 'fouquet-chroniques',
    title: 'Монфокон на миниатюре Жана Фуке',
    source: 'Жан Фуке, «Большие французские хроники» (BnF, Français 6465, л. 236)',
    year: 'ок. 1455–1460',
    description:
      'Фрагмент миниатюры с казнью амальрикан: виселица на холме между башнями Парижа. Низкий каменный цоколь, массивные столбы с заострёнными навершиями, два яруса балок с повешенными. Старейшее подробное изображение каменного Монфокона.',
    imagePath: '/assets/sources/fouquet-grandes-chroniques-c1460.jpg',
  },
  {
    id: 'chastillon-1608',
    title: 'Монфокон на виде госпиталя Сен-Луи',
    source: 'Клод Шастийон, гравюра вида госпиталя Сен-Луи',
    year: '1608',
    description:
      'Левый верхний угол большой гравюры: виселица на вершине холма со стороны госпиталя. Видны два яруса балок, низкий цоколь с маленькой арочной дверью, извилистая тропа и высокий крест на склоне слева. Изображение сделано, когда сооружение ещё стояло.',
    imagePath: '/assets/sources/chastillon-saint-louis-1608.jpg',
  },
  {
    id: 'vassalieu-1609',
    title: '«Mont Foucon» на плане Вассальё',
    source: 'План Парижа Вассальё (фрагмент)',
    year: '1609',
    description:
      'Холм с виселицей к северо-востоку от церкви Сен-Лоран и «Дома зачумлённых» на месте будущего госпиталя Сен-Луи. Виселица нарисована условной решётчатой башней; рядом крест у тропы и две малые виселицы.',
    imagePath: '/assets/sources/vassalieu-plan-1609.jpg',
  },
  {
    id: 'recon-overcast',
    title: 'Рендер 3D-модели проекта',
    source: 'Скриншот интерактивной модели (вид «Гравюра»)',
    year: '2026',
    description:
      'Кадр из интерактивной 3D-модели: П-образная колоннада из 16 столбов в три яруса на каменном цоколе, открытая лестница с парапетами на стороне входа, придорожный крест и деревни за холмом. Модель построена по плану и разрезу Виолле-ле-Дюка; это иллюстрация проекта, а не исторический источник.',
    imagePath: '/assets/model-render.webp',
  },
  {
    id: 'paris-plaque',
    title: 'Памятная табличка «Histoire de Paris»',
    source: 'Париж, X округ (улица де ла Гранж-о-Бель)',
    year: 'Современность',
    description:
      'Исторический знак на месте, где возвышался Монфокон. Упоминает Людовика Святого, Пьера де ла Бросса (1276), Пьера Реми (1335), снос в 1760 году и археологическую находку остатков двух столбов в 1954 году.',
    imagePath: '/assets/aistudio/image_34e997ff.png',
  },
];
