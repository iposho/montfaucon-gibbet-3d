# Contributing to Gibet de Montfaucon 3D

Спасибо за интерес к проекту! Ниже — краткий чеклист для локальной разработки и внесения изменений.

## Локальный запуск

```bash
npm install
npm run dev
```

Приложение откроется на `http://localhost:3000`.

## Добавление нового маркера (Hotspot)

1. Добавьте объект с последовательным `index`, уникальным `id` и 3D-координатами (`worldPos`, `cameraPos`, `cameraTarget`) в `src/data/montfauconData.ts`.
2. Добавьте переводы `title`, `subtitle`, `description`, `dimensions` для всех трёх языков (`ru`, `en`, `fr`) в `src/data/i18n.ts`.
3. Запустите `npm test` — тест автоматически проверит уникальность ID, последовательность индексов и полноту всех переводов.

## Добавление PBR-текстур

1. Поместите карты `*_diff.jpg`, `*_nor_gl.jpg`, `*_arm.jpg` (CC0) в `public/textures/<name>/`.
2. Укажите источник и лицензию в `public/textures/CREDITS.md`.
3. Подключите загрузку в `src/scene/pbrTextures.ts` и применение материала в `src/scene/MontfauconScene.ts`.

## Добавление пресета погоды

1. Добавьте запись в `ATMOSPHERE_PRESETS` (и `AtmosphereId`) в `src/data/montfauconData.ts` — включая `rainIntensity`, `cloudShadow`, `lightning`.
2. Добавьте подписи `atmospheres.<id>` для `ru`, `en`, `fr` в `src/data/i18n.ts` и иконку в `ATMOSPHERE_ICONS` / `ATMOSPHERE_IDS` в `src/components/PanoramaHUD.tsx`.
3. `npm test` проверит полноту переводов.

## Профилирование

В работающем приложении: `P` — оверлей FPS и draw calls, `B` — автоматический бенчмарк по всем камерам и погодам (вкладка должна оставаться видимой), `G` — вклад каждого эффекта в стоимость кадра, `J` — зонд подвисаний (8 с обычно + 8 с без чтения яркости: есть ли периодические пики кадра и на что они похожи), `Q` — ручной выбор качества (`auto → high → medium → low`). Перед и после изменений рендера сравнивайте таблицы `B` на реальном GPU (для зафиксированного высокого качества нажмите `Q` один раз).

## Changelog

После заметного изменения добавьте строку в раздел **Unreleased** файла `CHANGELOG.md` (Added / Changed / Fixed / Performance / Security) и вычеркните выполненный пункт в `docs/ROADMAP.md`.

## Проверка перед коммитом

```bash
npm test && npm run lint && npm run build
```

Если менялась графика (материалы, свет, камеры), прогоните `npm run e2e` — скриншоты всех видов сравниваются с базовыми в `e2e/__screenshots__`; после намеренного изменения обновите их через `npm run e2e:update` и положите в коммит.
