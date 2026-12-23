import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ARCHITECTURAL_HOTSPOTS,
  CAMERA_PRESETS,
  type ArchitecturalHotspot,
  type AtmosphereId,
  type CameraPresetId,
} from './data/montfauconData';
import { parseDeepLink, writeDeepLink } from './deepLink';
import { applyLanguageToHead } from './seoHead';
import { getInitialLanguage, LOCALES, saveLanguage, type Language } from './data/i18n';
import type {
  LoadProgress,
  LoadStageId,
  MontfauconSceneController,
  ProjectedHotspot,
} from './scene/MontfauconScene';
import { MontfauconAmbientAudio } from './scene/ambientAudio';
import { PanoramaHUD } from './components/PanoramaHUD';

const LOAD_STAGE_LABELS: Record<Language, Record<LoadStageId, string>> = {
  ru: {
    renderer: 'Инициализация WebGL и небесного IBL…',
    materials: 'Генерация процедурных PBR-материалов…',
    terrain: 'Построение холма Монфокон и дорог…',
    monument: 'Сборка каменного цоколя и 16 столбов…',
    surroundings: 'Панорама Парижа, вороны и детали…',
    shaders: 'Компиляция шейдеров, GTAO и тумана…',
    textures: 'Загрузка 2K PBR-текстур',
    ready: 'Готово',
  },
  en: {
    renderer: 'Initializing WebGL & sky IBL…',
    materials: 'Generating procedural PBR materials…',
    terrain: 'Building Butte de Montfaucon terrain…',
    monument: 'Constructing stone podium & 16 pillars…',
    surroundings: 'Building Paris skyline, ravens & props…',
    shaders: 'Compiling weathering, GTAO & fog shaders…',
    textures: 'Loading 2K PBR textures',
    ready: 'Ready',
  },
  fr: {
    renderer: 'Initialisation WebGL et ciel IBL…',
    materials: 'Génération des matériaux PBR…',
    terrain: 'Construction de la Butte de Montfaucon…',
    monument: 'Assemblage du massif et des 16 piliers…',
    surroundings: 'Panorama de Paris, corbeaux et détails…',
    shaders: 'Compilation des shaders, GTAO et brume…',
    textures: 'Chargement des textures PBR 2K',
    ready: 'Prêt',
  },
};

const REMAINING_LABEL: Record<Language, (rem: number, total: number) => string> = {
  ru: (rem, total) => (rem > 0 ? `осталось ${rem} из ${total}` : `${total} / ${total}`),
  en: (rem, total) => (rem > 0 ? `${rem} of ${total} remaining` : `${total} / ${total}`),
  fr: (rem, total) => (rem > 0 ? `${rem} sur ${total} restantes` : `${total} / ${total}`),
};

const SETTINGS_STORAGE_KEY = 'montfaucon:settings:v1';

interface SavedSettings {
  atmosphere?: AtmosphereId;
  cutaway?: boolean;
  showHotspots?: boolean;
  showBirds?: boolean;
  showFigures?: boolean;
  windStrength?: number;
  dockCollapsed?: boolean;
  timeOfDay?: number | null;
}

function loadSavedSettings(): SavedSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedSettings;
  } catch {
    return {};
  }
}

export default function App() {
  const initialSettings = useRef<SavedSettings | null>(null);
  if (initialSettings.current === null) {
    initialSettings.current = loadSavedSettings();
  }
  const saved = initialSettings.current;

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<MontfauconSceneController | null>(null);
  const audioRef = useRef<MontfauconAmbientAudio | null>(null);
  const hotspotButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [language, setLanguage] = useState<Language>(getInitialLanguage);
  const [activeCamera, setActiveCamera] = useState<CameraPresetId | null>('panorama');
  const [atmosphere, setAtmosphere] = useState<AtmosphereId>(saved.atmosphere ?? 'overcast');
  const [cutaway, setCutaway] = useState(saved.cutaway ?? false);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [easterEggToast, setEasterEggToast] = useState(false);
  const [freeView, setFreeView] = useState(false);
  const [freeViewHint, setFreeViewHint] = useState(false);
  const freeViewHintTimer = useRef<number>(0);
  // True while the cutaway was switched on by a preset/hotspot (the scene may then switch it off again when the camera leaves)
  const cutawayAutoRef = useRef(false);
  const easterEggTimer = useRef<number>(0);
  const [showHotspots, setShowHotspots] = useState(saved.showHotspots ?? true);
  const [showBirds, setShowBirds] = useState(saved.showBirds ?? true);
  const [showFigures, setShowFigures] = useState(saved.showFigures ?? true);
  const [windStrength, setWindStrength] = useState(saved.windStrength ?? 0.55);
  // Continuous time of day (null = one of the discrete weather presets is in charge)
  const [timeOfDay, setTimeOfDay] = useState<number | null>(saved.timeOfDay ?? null);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [selectedHotspot, setSelectedHotspot] = useState<ArchitecturalHotspot | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(saved.dockCollapsed ?? false);
  const [engravingOpacity, setEngravingOpacity] = useState(0);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  // Becomes true once the lazily loaded three.js scene chunk is mounted
  const [sceneReady, setSceneReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState<LoadProgress>({
    stage: 'renderer',
    percent: 4,
  });
  const [loaderDismissed, setLoaderDismissed] = useState(false);

  const locale = LOCALES[language];

  // Sync HTML lang attribute, page title & saved preference when switching language
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = locale.documentTitle;
    saveLanguage(language);
    applyLanguageToHead(language);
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

  // Mount Three.js scene controller once in isolated ref container.
  // The heavy scene chunk is imported dynamically so HUD & loader paint immediately.
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const audio = new MontfauconAmbientAudio();
    audio.setSceneDrivenCaws(true);
    audioRef.current = audio;

    let cancelled = false;
    let controller: MontfauconSceneController | null = null;

    void import('./scene/MontfauconScene').then(({ MontfauconSceneController }) => {
      if (cancelled) return;
      controller = new MontfauconSceneController(container, {
        onHotspotsProjected: handleHotspotsProjected,
        onWebglUnavailable: () => {
          setWebglUnavailable(true);
          setLoaderDismissed(true);
        },
        onManualCameraControl: () => {
          setAutoOrbit(false);
          setActiveCamera(null);
        },
        onCutawayAuto: (enabled) => setCutaway(enabled),
        onFreeViewExit: () => setFreeView(false),
        onEasterEgg: () => {
          setActiveCamera(null);
          setEasterEggToast(true);
          window.clearTimeout(easterEggTimer.current);
          easterEggTimer.current = window.setTimeout(() => setEasterEggToast(false), 6500);
        },
        onThunder: (delay, loudness) => audio.playThunder(delay, loudness),
        onRavenCaw: (x, y, z) => audio.playRavenCawAt(x, y, z),
        onListenerUpdate: (px, py, pz, fx, fy, fz) => audio.setListener(px, py, pz, fx, fy, fz),
        onLoadProgress: (progress) => {
          setLoadProgress(progress);
          if (progress.stage === 'ready') {
            audio.setEmitters(controller?.getChainPositions() ?? []);
            window.setTimeout(() => setLoaderDismissed(true), 320);
          }
        },
      });
      controllerRef.current = controller;
      setSceneReady(true);
    });

    return () => {
      cancelled = true;
      controller?.dispose();
      controllerRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, [handleHotspotsProjected]);

  // Persist user scene preferences in localStorage
  useEffect(() => {
    try {
      const payload: SavedSettings = {
        atmosphere,
        cutaway,
        showHotspots,
        showBirds,
        showFigures,
        windStrength,
        dockCollapsed,
        timeOfDay,
      };
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / private-mode errors
    }
  }, [atmosphere, cutaway, showHotspots, showBirds, showFigures, windStrength, dockCollapsed, timeOfDay]);

  // Sync interactive settings into the running Three.js controller without recreating the canvas
  useEffect(() => {
    controllerRef.current?.setAtmosphere(atmosphere);
  }, [atmosphere, sceneReady]);

  // Restore a saved time of day once the scene exists (it overrides the weather preset)
  useEffect(() => {
    if (sceneReady && timeOfDay !== null) controllerRef.current?.setTimeOfDay(timeOfDay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneReady]);

  useEffect(() => {
    controllerRef.current?.setCutaway(cutaway, cutawayAutoRef.current);
  }, [cutaway, sceneReady]);

  useEffect(() => {
    controllerRef.current?.setFreeView(freeView);
    window.clearTimeout(freeViewHintTimer.current);
    if (freeView) {
      setFreeViewHint(true);
      freeViewHintTimer.current = window.setTimeout(() => setFreeViewHint(false), 9000);
    } else {
      setFreeViewHint(false);
    }
  }, [freeView, sceneReady]);

  useEffect(() => {
    controllerRef.current?.setAutoOrbit(autoOrbit);
  }, [autoOrbit, sceneReady]);

  useEffect(() => {
    controllerRef.current?.setShowHotspots(showHotspots);
  }, [showHotspots, sceneReady]);

  useEffect(() => {
    controllerRef.current?.setShowBirds(showBirds);
    audioRef.current?.setBirdsEnabled(showBirds);
  }, [showBirds, sceneReady]);

  useEffect(() => {
    controllerRef.current?.setShowFigures(showFigures);
  }, [showFigures, sceneReady]);

  useEffect(() => {
    controllerRef.current?.setWindStrength(windStrength);
    audioRef.current?.setWindStrength(windStrength);
  }, [windStrength, sceneReady]);

  const handleSelectCamera = useCallback((id: CameraPresetId) => {
    const preset = CAMERA_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActiveCamera(id);
    setSelectedHotspot(null);
    writeDeepLink(id);
    setFreeView(false);
    if (typeof preset.suggestCutaway === 'boolean') {
      cutawayAutoRef.current = preset.suggestCutaway;
      setCutaway(preset.suggestCutaway);
    }
    controllerRef.current?.setCameraPreset(id);
    // The camera "walks" up to these views
    if (id === 'entrance') audioRef.current?.playFootsteps('stone', 5, 0.55);
    else if (id === 'roadWalk') audioRef.current?.playFootsteps('gravel', 7, 0.5);
  }, []);

  const handleSelectHotspot = useCallback((hotspot: ArchitecturalHotspot) => {
    setSelectedHotspot(hotspot);
    setActiveCamera(null);
    writeDeepLink(hotspot.id);
    setFreeView(false);
    if (hotspot.requiresCutaway) {
      cutawayAutoRef.current = true;
      setCutaway(true);
    }
    controllerRef.current?.flyTo(hotspot.cameraPos, hotspot.cameraTarget, 44);
  }, []);

  const handleToggleAudio = useCallback(() => {
    if (!audioRef.current) return;
    const isOn = audioRef.current.toggle();
    setAudioEnabled(isOn);
  }, []);

  // Open the view named in the URL hash (#vault, #crypt, #pillars …) once the scene is ready
  useEffect(() => {
    if (!sceneReady) return;
    const target = parseDeepLink(window.location.hash);
    if (!target) return;
    if (target.kind === 'camera') handleSelectCamera(target.id);
    else {
      const h = ARCHITECTURAL_HOTSPOTS.find((x) => x.id === target.id);
      if (h) handleSelectHotspot(h);
    }
  }, [sceneReady, handleSelectCamera, handleSelectHotspot]);

  // Keyboard shortcuts: H for Zen HUD collapse, 1-7 for camera presets, Escape to close hotspot
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'p' || e.key === 'P' || e.key === 'з' || e.key === 'З') {
        controllerRef.current?.togglePerfOverlay();
      } else if (e.key === 'b' || e.key === 'B' || e.key === 'и' || e.key === 'И') {
        void controllerRef.current?.runBenchmark();
      } else if (e.key === 'j' || e.key === 'J' || e.key === 'о' || e.key === 'О') {
        void controllerRef.current?.runHitchProbe();
      } else if (e.key === 'g' || e.key === 'G' || e.key === 'п' || e.key === 'П') {
        void controllerRef.current?.runCostBreakdown();
      } else if (e.key === 'q' || e.key === 'Q' || e.key === 'й' || e.key === 'Й') {
        controllerRef.current?.cycleQuality();
      } else if (e.key === 'Escape') {
        setSelectedHotspot(null);
        setFreeView(false);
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
    <main className="relative h-dvh w-screen overflow-hidden bg-[#0e0f11] select-none">
      {/* Dedicated empty mount node for the WebGL canvas */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 h-full w-full touch-none cursor-grab active:cursor-grabbing"
        aria-label={locale.canvasAriaLabel}
      />

      {/* Engraving Comparison Overlay (Viollet-le-Duc perspective plate) */}
      {engravingOpacity > 0 && !webglUnavailable && (
        <div
          className="pointer-events-none fixed inset-0 z-[8] flex items-center justify-center overflow-hidden"
          aria-hidden="true"
        >
          <img
            src="/assets/aistudio/image_c11429e1.png"
            alt=""
            className="h-full w-full object-contain select-none"
            style={{ opacity: engravingOpacity, mixBlendMode: 'luminosity' }}
          />
        </div>
      )}

      {/* Easter egg toast (author's monk): sits above the bottom dock, readable on phones */}
      {easterEggToast && !webglUnavailable && (
        <div
          role="status"
          aria-live="polite"
          data-testid="easter-egg-toast"
          className="pointer-events-auto fixed inset-x-3 bottom-24 z-30 mx-auto max-w-sm rounded-xl border border-[#e8c987]/40 bg-[#15171b]/92 px-4 py-3 text-left shadow-2xl backdrop-blur-md sm:bottom-28"
          onClick={() => setEasterEggToast(false)}
        >
          <p className="font-serif text-base text-[#e8c987]">{locale.easterEgg.title}</p>
          <p className="mt-1 text-[13px] leading-snug text-white/80">{locale.easterEgg.text}</p>
        </div>
      )}

      {/* Free view how-to: input scheme and the limits, shown for a few seconds after switching on */}
      {freeViewHint && freeView && !webglUnavailable && (
        <div
          role="status"
          aria-live="polite"
          data-testid="free-view-hint"
          className="pointer-events-auto fixed inset-x-3 bottom-24 z-30 mx-auto max-w-sm rounded-xl border border-white/15 bg-[#15171b]/92 px-4 py-3 text-left shadow-2xl backdrop-blur-md sm:bottom-28"
          onClick={() => setFreeViewHint(false)}
        >
          <p className="font-serif text-base text-[#f2dfbe]">{locale.freeView.title}</p>
          <p className="mt-1 text-[13px] leading-snug text-white/80">
            {window.matchMedia('(pointer: coarse)').matches ? locale.freeView.touch : locale.freeView.desktop}
          </p>
        </div>
      )}

      {/* Staged 3D Scene Progress Loader */}
      {!loaderDismissed && !webglUnavailable && (
        <div
          data-testid="loader"
          className={`fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#0e0f11]/95 px-6 backdrop-blur-sm transition-opacity duration-300 ${
            loadProgress.stage === 'ready' ? 'pointer-events-none opacity-0' : 'opacity-100'
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#15171b]/95 p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/logo.png"
                  alt=""
                  className="h-9 w-9 shrink-0 rounded-lg border border-white/10 object-cover"
                />
                <h1 className="font-display text-lg font-semibold tracking-wide text-[#f2eee7]">
                  {locale.documentTitle}
                </h1>
              </div>
              <span className="font-mono-tabular text-sm font-medium text-[#c8a26a]">
                {loadProgress.percent}%
              </span>
            </div>

            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#9a7b4f] to-[#d9b67e] transition-[width] duration-200 ease-out"
                style={{ width: `${Math.max(4, Math.min(100, loadProgress.percent))}%` }}
              />
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 text-xs text-[#b9b2a6]">
              <span className="truncate">
                {LOAD_STAGE_LABELS[language][loadProgress.stage]}
              </span>
              {loadProgress.stage === 'textures' &&
                loadProgress.totalAssets !== undefined &&
                loadProgress.loadedAssets !== undefined && (
                  <span className="shrink-0 font-mono-tabular text-[#8f887d]">
                    {REMAINING_LABEL[language](
                      Math.max(0, loadProgress.totalAssets - loadProgress.loadedAssets),
                      loadProgress.totalAssets,
                    )}
                  </span>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Graceful fallback if WebGL is unavailable */}
      {webglUnavailable && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#121316] p-6">
          <div className="max-w-xl rounded-xl border border-white/15 bg-[#181a1e] p-6 text-center">
            <img
              src="/assets/model-render.webp"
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
                className={`group absolute left-0 top-0 flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full border text-[11px] font-mono-tabular font-medium transition-colors duration-150 cursor-pointer ${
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
        engravingOpacity={engravingOpacity}
        onChangeLanguage={setLanguage}
        onSelectCamera={handleSelectCamera}
        onSelectAtmosphere={(id) => {
          setTimeOfDay(null);
          setAtmosphere(id);
          controllerRef.current?.setAtmosphere(id);
        }}
        timeOfDay={timeOfDay}
        webglUnavailable={webglUnavailable}
        onTimeChange={(t) => {
          setTimeOfDay(t);
          controllerRef.current?.setTimeOfDay(t);
        }}
        onToggleCutaway={() => {
          cutawayAutoRef.current = false; // a manual choice is never reverted by the scene
          setCutaway((prev) => !prev);
        }}
        onToggleFreeView={() => setFreeView((prev) => !prev)}
        freeView={freeView}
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
        onChangeEngravingOpacity={setEngravingOpacity}
        onToggleEngraving={() => {
          setEngravingOpacity((prev) => {
            if (prev > 0) return 0;
            handleSelectCamera('roadWalk');
            return 0.45;
          });
        }}
      />
    </main>
  );
}
