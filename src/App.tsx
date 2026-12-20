import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ARCHITECTURAL_HOTSPOTS,
  CAMERA_PRESETS,
  type ArchitecturalHotspot,
  type AtmosphereId,
  type CameraPresetId,
} from './data/montfauconData';
import { getInitialLanguage, LOCALES, saveLanguage, type Language } from './data/i18n';
import { MontfauconSceneController, type ProjectedHotspot } from './scene/MontfauconScene';
import { MontfauconAmbientAudio } from './scene/ambientAudio';
import { PanoramaHUD } from './components/PanoramaHUD';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<MontfauconSceneController | null>(null);
  const audioRef = useRef<MontfauconAmbientAudio | null>(null);
  const hotspotButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [language, setLanguage] = useState<Language>(getInitialLanguage);
  const [activeCamera, setActiveCamera] = useState<CameraPresetId | null>('panorama');
  const [atmosphere, setAtmosphere] = useState<AtmosphereId>('overcast');
  const [cutaway, setCutaway] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showBirds, setShowBirds] = useState(true);
  const [showFigures, setShowFigures] = useState(true);
  const [windStrength, setWindStrength] = useState(0.55);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [selectedHotspot, setSelectedHotspot] = useState<ArchitecturalHotspot | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const locale = LOCALES[language];

  // Sync HTML lang attribute, page title & saved preference when switching language
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = locale.documentTitle;
    saveLanguage(language);
  }, [language, locale.documentTitle]);

  // Direct DOM positioning for 3D-projected hotspot pins so React never re-renders per frame
  const handleHotspotsProjected = useCallback((points: ProjectedHotspot[]) => {
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const el = hotspotButtonRefs.current[p.id];
      if (!el) continue;
      if (p.visible) {
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      } else {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      }
    }
  }, []);

  // Mount Three.js scene controller once in isolated ref container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const audio = new MontfauconAmbientAudio();
    audioRef.current = audio;

    const controller = new MontfauconSceneController(container, {
      onHotspotsProjected: handleHotspotsProjected,
      onWebglUnavailable: () => setWebglUnavailable(true),
      onManualCameraControl: () => {
        setAutoOrbit(false);
        setActiveCamera(null);
      },
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, [handleHotspotsProjected]);

  // Sync interactive settings into the running Three.js controller without recreating the canvas
  useEffect(() => {
    controllerRef.current?.setAtmosphere(atmosphere);
  }, [atmosphere]);

  useEffect(() => {
    controllerRef.current?.setCutaway(cutaway);
  }, [cutaway]);

  useEffect(() => {
    controllerRef.current?.setAutoOrbit(autoOrbit);
  }, [autoOrbit]);

  useEffect(() => {
    controllerRef.current?.setShowHotspots(showHotspots);
  }, [showHotspots]);

  useEffect(() => {
    controllerRef.current?.setShowBirds(showBirds);
    audioRef.current?.setBirdsEnabled(showBirds);
  }, [showBirds]);

  useEffect(() => {
    controllerRef.current?.setShowFigures(showFigures);
  }, [showFigures]);

  useEffect(() => {
    controllerRef.current?.setWindStrength(windStrength);
    audioRef.current?.setWindStrength(windStrength);
  }, [windStrength]);

  const handleSelectCamera = useCallback((id: CameraPresetId) => {
    const preset = CAMERA_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActiveCamera(id);
    setSelectedHotspot(null);
    if (typeof preset.suggestCutaway === 'boolean') {
      setCutaway(preset.suggestCutaway);
    }
    controllerRef.current?.setCameraPreset(id);
  }, []);

  const handleSelectHotspot = useCallback((hotspot: ArchitecturalHotspot) => {
    setSelectedHotspot(hotspot);
    setActiveCamera(null);
    if (hotspot.requiresCutaway) {
      setCutaway(true);
    }
    controllerRef.current?.flyTo(hotspot.cameraPos, hotspot.cameraTarget, 44);
  }, []);

  const handleToggleAudio = useCallback(() => {
    if (!audioRef.current) return;
    const isOn = audioRef.current.toggle();
    setAudioEnabled(isOn);
  }, []);

  // Keyboard shortcuts: H for Zen HUD collapse, 1-7 for camera presets, Escape to close hotspot
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSelectedHotspot(null);
      } else if (e.key >= '1' && e.key <= '7') {
        const idx = parseInt(e.key, 10) - 1;
        const preset = CAMERA_PRESETS[idx];
        if (preset) handleSelectCamera(preset.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSelectCamera]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0e0f11] select-none">
      {/* Dedicated empty mount node for the WebGL canvas */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
        aria-label={locale.canvasAriaLabel}
      />

      {/* Subtle photographic vignette & film grain over the WebGL canvas */}
      <div
        className="pointer-events-none absolute inset-0 z-[5]"
        style={{
          background:
            'radial-gradient(ellipse at 50% 48%, rgba(0,0,0,0) 52%, rgba(18,21,24,0.26) 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 z-[5] opacity-[0.05] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
        aria-hidden="true"
      />

      {/* Graceful fallback if WebGL is unavailable */}
      {webglUnavailable && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#121316] p-6">
          <div className="max-w-xl rounded-xl border border-white/15 bg-[#181a1e] p-6 text-center">
            <img
              src="/assets/aistudio/image_8f1935d1.png"
              alt={locale.webglFallback.imageAlt}
              referrerPolicy="no-referrer"
              className="mx-auto mb-4 max-h-64 w-full rounded-lg object-cover"
            />
            <h2 className="font-display text-2xl font-semibold text-[#f5f2ec]">
              {locale.webglFallback.title}
            </h2>
            <p className="mt-2 text-sm text-[#b9b2a6]">{locale.webglFallback.description}</p>
          </div>
        </div>
      )}

      {/* 3D Projected Architectural Hotspot Pins */}
      {showHotspots && !webglUnavailable && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {ARCHITECTURAL_HOTSPOTS.map((h) => {
            const isSelected = selectedHotspot?.id === h.id;
            const localizedTitle = locale.hotspots[h.id]?.title ?? h.title;
            return (
              <button
                key={h.id}
                ref={(el) => {
                  hotspotButtonRefs.current[h.id] = el;
                }}
                type="button"
                onClick={() => handleSelectHotspot(h)}
                style={{
                  opacity: 0,
                  backgroundColor: isSelected ? '#c8a26a' : 'rgba(14, 15, 18, 0.86)',
                }}
                className={`group absolute left-0 top-0 flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-mono-tabular font-medium transition-colors duration-150 cursor-pointer ${
                  isSelected
                    ? 'border-[#f5e7cf] text-[#141311]'
                    : 'border-white/30 text-[#f2eee7] hover:border-[#c8a26a] hover:text-[#c8a26a]'
                }`}
                title={localizedTitle}
                aria-label={`${h.index}. ${localizedTitle}`}
              >
                <span>{h.index}</span>
                <span
                  className="pointer-events-none absolute left-full ml-2 hidden whitespace-nowrap rounded-md border border-white/15 px-2.5 py-1 text-[11px] font-sans font-medium text-[#f2eee7] group-hover:block"
                  style={{ backgroundColor: 'rgba(14, 15, 18, 0.92)' }}
                >
                  {localizedTitle}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Museum HUD & Collapsible Bottom Dock */}
      <PanoramaHUD
        language={language}
        activeCamera={activeCamera}
        atmosphere={atmosphere}
        cutaway={cutaway}
        autoOrbit={autoOrbit}
        showHotspots={showHotspots}
        showBirds={showBirds}
        showFigures={showFigures}
        windStrength={windStrength}
        audioEnabled={audioEnabled}
        selectedHotspot={selectedHotspot}
        dockCollapsed={dockCollapsed}
        onChangeLanguage={setLanguage}
        onSelectCamera={handleSelectCamera}
        onSelectAtmosphere={setAtmosphere}
        onToggleCutaway={() => setCutaway((prev) => !prev)}
        onToggleAutoOrbit={() => setAutoOrbit((prev) => !prev)}
        onToggleHotspots={() => {
          setShowHotspots((prev) => {
            if (prev) setSelectedHotspot(null);
            return !prev;
          });
        }}
        onToggleBirds={() => setShowBirds((prev) => !prev)}
        onToggleFigures={() => setShowFigures((prev) => !prev)}
        onWindChange={setWindStrength}
        onToggleAudio={handleToggleAudio}
        onCloseHotspot={() => setSelectedHotspot(null)}
        onToggleDock={() => setDockCollapsed((prev) => !prev)}
      />
    </main>
  );
}
