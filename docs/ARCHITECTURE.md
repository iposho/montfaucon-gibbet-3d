# Архитектура приложения

Приложение построено на **React 19 + TypeScript + Three.js + Tailwind CSS 4** (сборка **Vite 8**). UI-слой и 3D-движок строго разделены: React управляет состоянием интерфейса, локализацией и хотспотами, а `MontfauconSceneController` инкапсулирует WebGL-рендерер, сцену, освещение и цикл анимации.

## Схема модулей

```text
src/
├── App.tsx                       # Корневое состояние UI, горячие клавиши (1-7, H, Esc), проекция 3D-маркеров
├── components/
│   └── PanoramaHUD.tsx           # Трёхъязычный HUD, компактный 2-рядный нижний док, карточка хотспота, архив
├── data/
│   ├── montfauconData.ts         # Пресеты камер, атмосфер, координаты 8 хотспотов, архивные листы
│   ├── i18n.ts                   # Полные переводы RU / EN / FR и историческая хроника
│   └── __tests__/
│       └── montfauconData.test.ts # Юнит-тесты данных, локализации и наличия ассетов в public/
└── scene/
    ├── MontfauconScene.ts        # Контроллер Three.js: renderer, camera, OrbitControls, PMREM, цикл tick()
    ├── monument.ts               # Монумент: инстансированная каменная кладка, 16 столбов, склеп, балки, цепи, лестницы
    ├── terrain.ts                # Рельеф холма Монфокон (groundHeightAt), дорога в Мо, валуны, деревья
    ├── surroundings.ts           # Небосвод (GLSL FBM), придорожный крест, монах-пасхалка, Париж, Сен-Луи, вороны
    ├── textures.ts               # Процедурные 1024×1024 PBR-карты и world-space weathering GLSL
    ├── pbrTextures.ts            # Асинхронная загрузка CC0 PBR-карт из public/textures/ с fallback
    └── ambientAudio.ts           # Процедурный Web Audio синтезатор (ветер, скрип цепей, крики воронов)
```

## Граф 3D-сцены и поток данных

```mermaid
flowchart LR
  UI["App.tsx + PanoramaHUD.tsx\n(React 19, RU/EN/FR)"] -->|"камера, атмосфера,\nразрез, ветер, тогглы"| Ctrl["MontfauconSceneController\n(Three.js WebGLRenderer)"]
  Ctrl -->|"проекция 8 хотспотов\n(x, y, visible)"| UI
  Ctrl --> Mon["monument.ts\n(InstancedMesh кладка,\n16 столбов, склеп B, люк C)"]
  Ctrl --> Ter["terrain.ts\n(холм Монфокон,\nдорога, деревья)"]
  Ctrl --> Sur["surroundings.ts\n(небо, крест, монах,\nПариж, Сен-Луи, вороны)"]
  PBR["pbrTextures.ts\n(Poly Haven CC0)"] -->|"async upgrade"| Ctrl
  Proc["textures.ts\n(1024px PBR + GLSL)"] --> Ctrl
```

## Производительность и рендеринг

- **Инстансированная кладка (`InstancedMesh`):** Все тёсаные известняковые блоки цоколя и 16 столбов рендерятся двумя `InstancedMesh` (основной массив + разрезная западная стена `cutawayWallGroup`) поверх тёмного утопленного растворного ядра (`mortarCoreMat`). Каждый блок получает случайный сдвиг и поворот UV через атрибут `aStoneUv`.
- **Плавный разрез цоколя (Cutaway):** Западная стена (`-X`) с арочной решёткой склепа плавно растворяется через `opacity` и смещение по `Y`, открывая стрельчатый свод подвала-оссуария (`B`).
- **Освещение и атмосфера:** 3-точечный свет (`HemisphereLight` + `DirectionalLight` с `PCFSoftShadowMap 2048×2048` + `rimLight`), студийный `RoomEnvironment` PMREM для микробликов на кованом железе и `FogExp2`, синхронизированный с горизонтом шейдерного неба.
- **Проекция 3D-маркеров:** В каждом кадре `MontfauconSceneController` проецирует 8 мировых координат `ARCHITECTURAL_HOTSPOTS` в экранные координаты (без аллокаций — используются переиспользуемые векторы и буферы) и передаёт их в `App.tsx`.
- **Защита от software WebGL:** При обнаружении `SwiftShader` / `llvmpipe` автоматически снижается `pixelRatio`, отключаются тени и демпфирование для стабильного FPS.
