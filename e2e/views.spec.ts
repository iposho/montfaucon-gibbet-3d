import { expect, test, type Page } from '@playwright/test';
import { CAMERA_PRESETS } from '../src/data/montfauconData.ts';

const SETTINGS_KEY = 'montfaucon:settings:v1';

async function openView(page: Page, id: string) {
  // Quiet, repeatable scene: no birds, no marker labels, collapsed dock, still air.
  await page.addInitScript(
    ([key]) => {
      localStorage.setItem(
        key,
        JSON.stringify({ atmosphere: 'overcast', showBirds: false, showHotspots: false, windStrength: 0, dockCollapsed: true }),
      );
    },
    [SETTINGS_KEY],
  );
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`/#${id}`);
  await page.getByTestId('loader').waitFor({ state: 'detached', timeout: 200_000 });
  // Fix the quality tier (high): the adaptive governor would otherwise drop tiers on slow software GL
  await page.evaluate(() => (window as unknown as { __mf?: { cycleQuality(): string } }).__mf?.cycleQuality());
  await page.waitForTimeout(6_000); // camera fly-in + a few settled frames
  return errors;
}

for (const preset of CAMERA_PRESETS) {
  test(`view ${preset.id} renders and matches its baseline`, async ({ page }) => {
    const errors = await openView(page, preset.id);

    // The camera must land where the preset says (software GL renders slowly, so poll for the fly-in to finish).
    const [px, py, pz] = preset.position;
    await expect
      .poll(
        async () => {
          const pos = await page.evaluate(() => {
            const mf = (window as unknown as { __mf?: { camera: { position: { toArray(): number[] } } } }).__mf;
            return mf?.camera.position.toArray() ?? null;
          });
          if (!pos) return Infinity;
          return Math.hypot(pos[0] - px, pos[1] - py, pos[2] - pz);
        },
        { message: 'camera distance to preset position', timeout: 90_000, intervals: [2_000] },
      )
      .toBeLessThan(1.5);
    await page.waitForTimeout(3_000);

    expect(errors).toEqual([]);
    // One shot, no stabilisation loop: the scene always moves (clouds, smoke, sails), so waiting for two identical
    // frames never ends on slow software GL. The pixel tolerance in playwright.config.ts absorbs the drift.
    expect(await page.locator('canvas').first().screenshot()).toMatchSnapshot(`${preset.id}.png`);
  });
}
