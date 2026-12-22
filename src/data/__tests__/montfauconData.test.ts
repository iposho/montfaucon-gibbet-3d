import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ARCHIVAL_PLATES,
  ARCHITECTURAL_HOTSPOTS,
  ATMOSPHERE_PRESETS,
  CAMERA_PRESETS,
  type AtmosphereId,
} from '../montfauconData';
import { LOCALES, SUPPORTED_LANGUAGES } from '../i18n';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

describe('Montfaucon data & localization integrity', () => {
  it('has unique hotspot IDs and sequential 1-based indices including the charnel well', () => {
    const ids = new Set<string>();
    ARCHITECTURAL_HOTSPOTS.forEach((h, i) => {
      assert.equal(h.index, i + 1, `Hotspot ${h.id} should have index ${i + 1}`);
      assert.ok(!ids.has(h.id), `Duplicate hotspot id: ${h.id}`);
      ids.add(h.id);
      assert.equal(h.worldPos.length, 3);
      assert.equal(h.cameraPos.length, 3);
      assert.equal(h.cameraTarget.length, 3);
    });
    assert.ok(ids.has('well'), 'Expected central charnel well hotspot');
  });

  it('provides complete RU / EN / FR translations for all hotspots, cameras, atmospheres and plates', () => {
    const atmoIds = Object.keys(ATMOSPHERE_PRESETS) as AtmosphereId[];

    for (const { code } of SUPPORTED_LANGUAGES) {
      const locale = LOCALES[code];
      assert.ok(locale, `Missing locale ${code}`);

      for (const h of ARCHITECTURAL_HOTSPOTS) {
        const entry = locale.hotspots[h.id];
        assert.ok(entry?.title, `Missing ${code} title for hotspot ${h.id}`);
        assert.ok(entry?.description, `Missing ${code} description for hotspot ${h.id}`);
      }

      for (const cam of CAMERA_PRESETS) {
        const entry = locale.cameras[cam.id];
        assert.ok(entry?.label, `Missing ${code} label for camera ${cam.id}`);
        assert.ok(entry?.shortLabel, `Missing ${code} shortLabel for camera ${cam.id}`);
      }

      for (const atmo of atmoIds) {
        const entry = locale.atmospheres[atmo];
        assert.ok(entry?.label, `Missing ${code} label for atmosphere ${atmo}`);
      }

      for (const plate of ARCHIVAL_PLATES) {
        const entry = locale.plates[plate.id];
        assert.ok(entry?.title, `Missing ${code} title for plate ${plate.id}`);
      }
    }
  });

  it('ensures all archival plate images and external PBR textures exist in public/', () => {
    for (const plate of ARCHIVAL_PLATES) {
      const fullPath = path.join(PUBLIC_DIR, plate.imagePath.replace(/^\//, ''));
      assert.ok(fs.existsSync(fullPath), `Missing archival plate asset: ${plate.imagePath}`);
    }

    // Ground and road ship only as 1K sets; the rest also have a 2K set.
    const sets = ['limestone', 'wood', 'iron', '1k/ground', '1k/road'];
    for (const dir of sets) {
      const folder = dir.split('/').pop()!;
      for (const suffix of ['diff', 'nor_gl', 'arm']) {
        const texPath = path.join(PUBLIC_DIR, 'textures', dir, `${folder}_${suffix}.webp`);
        assert.ok(fs.existsSync(texPath), `Missing PBR texture: ${texPath}`);
      }
    }
  });
});
