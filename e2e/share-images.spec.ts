import { expect, test } from '@playwright/test';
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
    // Fix the quality tier (high): the adaptive governor would otherwise drop tiers on slow software GL
    await page.evaluate(() => (window as unknown as { __mf?: { cycleQuality(): string } }).__mf?.cycleQuality());
    // Hide every HUD layer: only the WebGL canvas stays.
    await page.addStyleTag({ content: 'main > *:not(:first-child) { display: none !important; }' });
    // Wait for the fly-in to finish (slow on software GL), then a few settled frames.
    const [px, py, pz] = preset.position;
    await expect
      .poll(
        async () => {
          const pos = await page.evaluate(() => {
            const mf = (window as unknown as { __mf?: { camera: { position: { toArray(): number[] } } } }).__mf;
            return mf?.camera.position.toArray() ?? null;
          });
          return pos ? Math.hypot(pos[0] - px, pos[1] - py, pos[2] - pz) : Infinity;
        },
        { timeout: 90_000, intervals: [2_000] },
      )
      .toBeLessThan(1.5);
    await page.waitForTimeout(4_000);
    await page.locator('canvas').first().screenshot({ path: `${OUT}/${preset.id}.png` });
  });
}
