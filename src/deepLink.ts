import { ARCHITECTURAL_HOTSPOTS, CAMERA_PRESETS } from './data/montfauconData.ts';

export type DeepLinkTarget =
  | { kind: 'camera'; id: (typeof CAMERA_PRESETS)[number]['id'] }
  | { kind: 'hotspot'; id: string };

/** Friendly aliases accepted in the URL hash in addition to the internal ids. */
const ALIASES: Record<string, string> = {
  crypt: 'vault',
  ossuary: 'vault',
  gate: 'entrance',
  road: 'roadWalk',
  paris: 'parisView',
  gravure: 'engraving',
};

/** Parse `#vault`, `#crypt`, `#pillars` … into a camera preset or hotspot (case-insensitive). */
export function parseDeepLink(hash: string): DeepLinkTarget | null {
  const raw = decodeURIComponent(hash.replace(/^#/, '')).trim();
  if (!raw) return null;
  const key = ALIASES[raw.toLowerCase()] ?? raw;
  const camera = CAMERA_PRESETS.find((p) => p.id.toLowerCase() === key.toLowerCase());
  if (camera) return { kind: 'camera', id: camera.id };
  const hotspot = ARCHITECTURAL_HOTSPOTS.find((h) => h.id.toLowerCase() === key.toLowerCase());
  return hotspot ? { kind: 'hotspot', id: hotspot.id } : null;
}

/** Reflect the current view in the address bar without adding history entries. */
export function writeDeepLink(id: string | null): void {
  try {
    const url = window.location.pathname + window.location.search + (id ? `#${id}` : '');
    window.history.replaceState(null, '', url);
  } catch {
    // Sandboxed iframes may forbid history changes.
  }
}
