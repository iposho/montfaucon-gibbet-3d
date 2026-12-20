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

## Проверка перед коммитом

```bash
npm test && npm run lint && npm run build
```
