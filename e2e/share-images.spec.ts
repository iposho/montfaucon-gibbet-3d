import { test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { CAMERA_PRESETS } from '../src/data/montfauconData.ts';

/**
 * Generates the 1200×630 share previews in public/assets/share/<view>.png (convert to JPEG afterwards, see
 * docs/ASSETS_AND_PBR.md). Only runs with SHARE=1:  SHARE=1 npx playwright test share-images
 */
test.skip(!process.env.SHARE, 'set SHARE=1 to regenerate share images');

const OUT = 'public/assets/share';

for (const preset of CAMERA_PRESETS) {
  test(`share image ${preset.id}`, async ({ page }) => {
    mkdirSync(OUT, { recursive: true });
    await page.addInitScript(() => {
      localStorage.setItem(
        'montfaucon:settings:v1',
        JSON.stringify({ atmosphere: 'overcast', showBirds: false, showHotspots: false, windStrength: 0.3, dockCollapsed: true }),
      );
    });
    await page.goto(`/#${preset.id}`);
    await page.getByTestId('loader').waitFor({ state: 'detached', timeout: 200_000 });
    // Hide every HUD layer: only the WebGL canvas stays.
    await page.addStyleTag({ content: 'main > *:not(:first-child) { display: none !important; }' });
    await page.waitForTimeout(7_000);
    await page.locator('canvas').first().screenshot({ path: `${OUT}/${preset.id}.png` });
  });
}
