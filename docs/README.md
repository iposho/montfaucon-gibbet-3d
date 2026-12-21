# Gibet de Montfaucon 3D — Documentation

Welcome to the technical and historical documentation for the interactive 3D reconstruction of the medieval royal gallows of **Montfaucon** (*Gibet de Montfaucon*, Paris, c. 1335).

## Documentation Sections

| Document | Contents |
| :--- | :--- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Application architecture, Three.js scene graph, modules, render loop, and HUD |
| [HISTORICAL_SOURCES.md](./HISTORICAL_SOURCES.md) | Historical sources (Sauval, Viollet-le-Duc), proportion comparison table, ossuary vault (`B`), and charnel well (`C`) |
| [ASSETS_AND_PBR.md](./ASSETS_AND_PBR.md) | PBR texture pipeline (procedural + Poly Haven CC0), world-space weathering GLSL shader, and assets |
| [ROADMAP.md](./ROADMAP.md) | Completed milestones and future development plans |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Contributor guide: local setup, adding hotspots, and PBR textures |
| [CREDITS.md](../public/textures/CREDITS.md) | Licenses and attribution for scanned PBR textures |

## Quick Commands

```bash
npm run dev      # Local dev server (http://localhost:3000)
npm test         # Unit tests for data integrity, i18n, and public/ assets
npm run lint     # TypeScript type-check (tsc --noEmit)
npm run build    # Production Vite build
```
