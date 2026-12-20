# Документация проекта «Gibet de Montfaucon 3D»

Добро пожаловать в техническую и историческую документацию интерактивной 3D-реконструкции средневековой королевской виселицы **Монфокон** (*Gibet de Montfaucon*, Париж, ок. 1335).

## Разделы документации

| Документ | Содержание |
| :--- | :--- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Архитектура приложения, граф 3D-сцены Three.js, модули, цикл рендера и HUD |
| [HISTORICAL_SOURCES.md](./HISTORICAL_SOURCES.md) | Исторические источники (Соваль, Виолле-ле-Дюк), таблица пропорций, подвал-оссуарий (`B`) и колодец (`C`) |
| [ASSETS_AND_PBR.md](./ASSETS_AND_PBR.md) | Конвейер PBR-текстур (процедурные + Poly Haven CC0), GLSL-шейдер выветривания и ассеты |
| [ROADMAP.md](./ROADMAP.md) | Выполненные этапы и планы развития проекта |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Руководство для контрибьюторов: запуск, добавление маркеров и PBR-текстур |
| [CREDITS.md](../public/textures/CREDITS.md) | Лицензии и атрибуция сканированных PBR-текстур |

## Быстрые команды

```bash
npm run dev      # Локальный dev-сервер (http://localhost:3000)
npm test         # Юнит-тесты целостности данных, i18n и ассетов
npm run lint     # Проверка типов TypeScript (tsc --noEmit)
npm run build    # Production-сборка Vite
```
