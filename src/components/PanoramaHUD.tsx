import React, { useState } from 'react';
import {
  Bird,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudFog,
  CloudLightning,
  Sun,
  Compass,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Footprints,
  Moon,
  RotateCw,
  Sunset,
  User,
  Volume2,
  VolumeX,
  Wind,
  X,
  FileText,
} from 'lucide-react';
import {
  ARCHIVAL_PLATES,
  ARCHITECTURAL_HOTSPOTS,
  CAMERA_PRESETS,
  type ArchitecturalHotspot,
  type AtmosphereId,
  type CameraPresetId,
} from '../data/montfauconData';
import { LOCALES, SUPPORTED_LANGUAGES, type Language } from '../data/i18n';
import { ARTICLE_UI, articlePath } from '../data/seo';

const GITHUB_REPO_URL: string =
  (import.meta.env.VITE_GITHUB_URL as string | undefined)?.trim() ||
  'https://github.com/iposho/montfaucon-gibbet-3d';

interface PanoramaHUDProps {
  language: Language;
  activeCamera: CameraPresetId | null;
  atmosphere: AtmosphereId;
  cutaway: boolean;
  freeView: boolean;
  autoOrbit: boolean;
  showHotspots: boolean;
  showBirds: boolean;
  showFigures: boolean;
  windStrength: number;
  timeOfDay: number | null;
  /** When WebGL is missing every 3D control is pointless, so the dock is hidden. */
  webglUnavailable?: boolean;
  audioEnabled: boolean;
  selectedHotspot: ArchitecturalHotspot | null;
  dockCollapsed: boolean;
  engravingOpacity: number;
  onChangeLanguage: (lang: Language) => void;
  onSelectCamera: (id: CameraPresetId) => void;
  onSelectAtmosphere: (id: AtmosphereId) => void;
  onToggleCutaway: () => void;
  onToggleFreeView: () => void;
  onToggleAutoOrbit: () => void;
  onToggleHotspots: () => void;
  onToggleBirds: () => void;
  onToggleFigures: () => void;
  onWindChange: (val: number) => void;
  onTimeChange: (val: number) => void;
  onToggleAudio: () => void;
  onCloseHotspot: () => void;
  onToggleDock: () => void;
  onToggleEngraving: () => void;
  onChangeEngravingOpacity: (val: number) => void;
}

const ATMOSPHERE_ICONS: Record<AtmosphereId, React.ReactNode> = {
  overcast: <Cloud className="w-3.5 h-3.5" />,
  dusk: <Sunset className="w-3.5 h-3.5" />,
  fog: <CloudFog className="w-3.5 h-3.5" />,
  night: <Moon className="w-3.5 h-3.5" />,
  storm: <CloudLightning className="w-3.5 h-3.5" />,
};

const ATMOSPHERE_IDS: AtmosphereId[] = ['overcast', 'dusk', 'fog', 'night', 'storm'];

function GitHubIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

export const PanoramaHUD: React.FC<PanoramaHUDProps> = ({
  language,
  activeCamera,
  atmosphere,
  cutaway,
  freeView,
  autoOrbit,
  showHotspots,
  showBirds,
  showFigures,
  windStrength,
  timeOfDay,
  webglUnavailable = false,
  audioEnabled,
  selectedHotspot,
  dockCollapsed,
  engravingOpacity,
  onChangeLanguage,
  onSelectCamera,
  onSelectAtmosphere,
  onToggleCutaway,
  onToggleFreeView,
  onToggleAutoOrbit,
  onToggleHotspots,
  onToggleBirds,
  onToggleFigures,
  onWindChange,
  onTimeChange,
  onToggleAudio,
  onCloseHotspot,
  onToggleDock,
  onToggleEngraving,
  onChangeEngravingOpacity,
}) => {
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveTab, setArchiveTab] = useState<'plates' | 'history'>('plates');
  const [activePlateIdx, setActivePlateIdx] = useState(0);

  const t = LOCALES[language];
  const activePlate = ARCHIVAL_PLATES[activePlateIdx];
  const activePlateText = t.plates[activePlate.id] ?? activePlate;
  const selectedHotspotText = selectedHotspot
    ? t.hotspots[selectedHotspot.id] ?? selectedHotspot
    : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top Bar: Minimal editorial title on left + language switcher, markers, archive & GitHub on right */}
      <header className="flex items-start justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:gap-3 sm:px-4 sm:pt-4 md:px-7 md:pt-5">
        <div
          className="pointer-events-auto min-w-0 rounded-lg border border-white/10 px-2.5 py-1.5 sm:px-4 sm:py-2.5"
          style={{ backgroundColor: 'rgba(14, 15, 18, 0.82)' }}
        >
          <h1 className="font-display text-base font-semibold tracking-wide text-[#f2eee7] leading-none sm:text-xl md:text-2xl truncate">
            {t.header.title}
          </h1>
          <div className="mt-1 hidden sm:flex items-center gap-2 text-[11px] tracking-wide text-[#a9a296] whitespace-nowrap">
            <span>{t.header.subtitle}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{t.header.years}</span>
            <span className="hidden md:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden md:inline">{t.header.location}</span>
            <span aria-hidden="true">·</span>
            <a
              href="https://kuzyak.in"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#c8a26a]/90 hover:text-[#e5c48c] transition-colors"
            >
              © kuzyak.in
            </a>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Segmented Language Switcher (RU / EN / FR) */}
          <div
            className="flex items-center gap-0.5 rounded-lg border border-white/10 p-0.5 sm:p-1"
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.84)' }}
            role="group"
            aria-label={t.header.languageLabel}
          >
            {SUPPORTED_LANGUAGES.map((item) => {
              const active = language === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => onChangeLanguage(item.code)}
                  title={item.nativeName}
                  aria-pressed={active}
                  className={`rounded-md px-1.5 py-1 sm:px-2 text-[11px] font-medium font-mono-tabular transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#c8a26a] text-[#141311]'
                      : 'text-[#a9a296] hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleHotspots}
            className={`flex items-center gap-2 rounded-lg border p-2 sm:px-3 sm:py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showHotspots
                ? 'border-[#c8a26a]/50 text-[#f2eee7]'
                : 'border-white/10 text-[#a9a296] hover:text-[#f2eee7]'
            }`}
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.84)' }}
            title={t.header.hotspotsTooltip}
          >
            {showHotspots ? (
              <Eye className="w-3.5 h-3.5 text-[#c8a26a]" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            <span className="hidden md:inline">
              {t.header.hotspotsButton} ({ARCHITECTURAL_HOTSPOTS.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setArchiveOpen(true)}
            className="flex items-center gap-2 rounded-lg border border-white/10 p-2 sm:px-3.5 sm:py-2 text-xs font-medium text-[#eae6df] transition-colors hover:border-[#c8a26a]/50 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.84)' }}
            aria-label={t.header.archiveButton}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#c8a26a]" />
            <span className="hidden sm:inline">{t.header.archiveButton}</span>
          </button>

          <a
            href={articlePath(language)}
            className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-2 text-xs font-medium text-[#c9c3b8] transition-colors hover:border-[#c8a26a]/50 hover:text-white whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.84)' }}
            title={ARTICLE_UI[language].tooltip}
            aria-label={ARTICLE_UI[language].tooltip}
          >
            <FileText className="w-3.5 h-3.5 text-[#c8a26a]" />
            <span className="hidden xl:inline">{ARTICLE_UI[language].link}</span>
          </a>

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-2 text-xs font-medium text-[#c9c3b8] transition-colors hover:border-[#c8a26a]/50 hover:text-white whitespace-nowrap shrink-0"
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.84)' }}
            title={t.header.githubTooltip}
            aria-label={t.header.githubTooltip}
          >
            <GitHubIcon className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">{t.header.githubLabel}</span>
          </a>
        </div>
      </header>

      {/* Active Hotspot Detail Card (anchored gently above the bottom dock when a pin is selected) */}
      {selectedHotspot && selectedHotspotText && (
        <div className="pointer-events-none flex justify-center px-3 sm:px-4 mb-2 mt-auto">
          <aside
            className="pointer-events-auto w-full max-w-lg max-h-[42dvh] overflow-y-auto rounded-xl border border-white/15 px-4 py-3 sm:px-5 sm:py-4 shadow-2xl"
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.92)' }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#c8a26a]">
                  <span className="font-mono-tabular">0{selectedHotspot.index}.</span>
                  <span>{selectedHotspotText.subtitle}</span>
                </div>
                <h2 className="font-display mt-0.5 text-xl font-semibold text-[#f5f2ec] leading-snug">
                  {selectedHotspotText.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onCloseHotspot}
                className="rounded-md p-1.5 text-[#9c968b] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label={t.hotspotCard.closeAria}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-[#cfc9be]">
              {selectedHotspotText.description}
            </p>
            {selectedHotspotText.dimensions && (
              <div className="mt-3 border-t border-white/10 pt-2 text-[11px] text-[#9b9488] font-mono-tabular">
                {selectedHotspotText.dimensions}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Mid-Screen Occlusion) */}
      <div className="pointer-events-none flex flex-col items-center px-2 sm:px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-5">
        {/* Engraving Overlay Opacity Slider Pill (visible when comparison mode is active) */}
        {engravingOpacity > 0 && (
          <div
            className="pointer-events-auto mb-2 flex items-center gap-2.5 rounded-full border border-[#c8a26a]/40 px-3.5 py-1.5 text-xs text-[#f2eee7] shadow-xl backdrop-blur-md"
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.9)' }}
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#c8a26a] shrink-0" />
            <span className="text-[11px] text-[#cfc9be] whitespace-nowrap">
              {language === 'ru' ? 'Гравюра' : language === 'fr' ? 'Gravure' : 'Engraving'}
            </span>
            <input
              type="range"
              min={0.05}
              max={0.95}
              step={0.05}
              value={engravingOpacity}
              onChange={(e) => onChangeEngravingOpacity(parseFloat(e.target.value))}
              className="w-24 sm:w-32 accent-[#c8a26a] cursor-pointer"
              aria-label={
                language === 'ru'
                  ? 'Прозрачность наложения гравюры'
                  : language === 'fr'
                    ? 'Opacité de la gravure'
                    : 'Engraving overlay opacity'
              }
            />
            <span className="font-mono-tabular text-[11px] text-[#c8a26a] w-8 text-right">
              {Math.round(engravingOpacity * 100)}%
            </span>
            <button
              type="button"
              onClick={() => onChangeEngravingOpacity(0)}
              className="rounded-full p-0.5 text-[#9c968b] hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label={
                language === 'ru'
                  ? 'Закрыть наложение гравюры'
                  : language === 'fr'
                    ? 'Fermer la superposition de la gravure'
                    : 'Close engraving overlay'
              }
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {/* Collapse / Expand Zen Mode Tab */}
        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-md border border-white/12 px-3 py-1 text-[11px] font-medium text-[#c5bfb4] transition-colors hover:border-white/25 hover:text-white cursor-pointer whitespace-nowrap"
          style={{ backgroundColor: 'rgba(14, 15, 18, 0.86)' }}
          title={t.dock.toggleTooltip}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>{t.dock.showPanel}</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>{t.dock.hidePanel}</span>
            </>
          )}
        </button>

        {/* Main Consolidated Compact 2-Row Dock */}
        <div
          className={`pointer-events-auto w-full sm:w-fit max-w-[calc(100vw-1rem)] sm:max-w-[94vw] overflow-hidden rounded-xl border border-white/12 shadow-2xl backdrop-blur-md transition-all duration-300 ease-out ${
            webglUnavailable ? 'hidden' : ''
          } ${
            dockCollapsed
              ? 'max-h-0 translate-y-6 opacity-0 pointer-events-none border-transparent'
              : 'max-h-[260px] translate-y-0 opacity-100'
          }`}
          style={{ backgroundColor: 'rgba(14, 15, 18, 0.86)' }}
        >
          <div className="flex flex-col divide-y divide-white/[0.08]">
            {/* Row 1: Camera Panorama Presets (horizontally scrollable chips on narrow screens) */}
            <div className="no-scrollbar flex items-center justify-start sm:justify-center gap-1.5 overflow-x-auto overscroll-x-contain px-2 py-1.5 sm:px-2.5 sm:py-2">
              <Compass className="w-3.5 h-3.5 text-[#9a9387] shrink-0 hidden sm:block" />
              <div className="flex items-center gap-0.5 rounded-lg bg-white/[0.04] p-0.5 shrink-0">
                {CAMERA_PRESETS.map((preset) => {
                  const isActive = activeCamera === preset.id;
                  const camText = t.cameras[preset.id];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectCamera(preset.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-[#c8a26a] text-[#141311]'
                          : 'text-[#c9c3b8] hover:bg-white/[0.07] hover:text-white'
                      }`}
                      title={camText.label}
                    >
                      {camText.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 2: Atmosphere + Scene Toggles + Wind + Audio (single-row horizontal scroll on mobile) */}
            <div className="no-scrollbar flex flex-nowrap sm:flex-wrap items-center justify-start sm:justify-center gap-1.5 overflow-x-auto overscroll-x-contain px-2 py-1.5 sm:px-2.5 sm:py-2">
              {/* Atmosphere Switcher (compact icons with tooltips) */}
              <div className="flex items-center gap-0.5 rounded-lg bg-white/[0.04] p-0.5 shrink-0">
                {ATMOSPHERE_IDS.map((id) => {
                  const isActive = atmosphere === id;
                  const atmoText = t.atmospheres[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectAtmosphere(id)}
                      className={`flex items-center justify-center rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-white/15 text-white'
                          : 'text-[#a9a296] hover:bg-white/[0.06] hover:text-[#eae6df]'
                      }`}
                      title={atmoText.label}
                      aria-label={atmoText.label}
                    >
                      {ATMOSPHERE_ICONS[id]}
                    </button>
                  );
                })}
              </div>

              <div className="h-5 w-px bg-white/10 shrink-0" />

              {/* Scene Element Toggles */}
              <div className="flex flex-nowrap items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleCutaway}
                  aria-pressed={cutaway}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    cutaway
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#c2bcb1] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title={t.dock.cutawayTooltip}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.dock.cutaway}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleFreeView}
                  aria-pressed={freeView}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    freeView
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#c2bcb1] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title={t.dock.freeViewTooltip}
                  aria-label={t.dock.freeView}
                  data-testid="free-view-toggle"
                >
                  <Footprints className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.dock.freeView}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleBirds}
                  aria-pressed={showBirds}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showBirds
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#c2bcb1] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title={t.dock.birdsTooltip}
                >
                  <Bird className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.dock.birds}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleFigures}
                  aria-pressed={showFigures}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showFigures
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#c2bcb1] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title={t.dock.figuresTooltip}
                >
                  <User className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.dock.figures}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleEngraving}
                  aria-pressed={engravingOpacity > 0}
                  className={`flex items-center justify-center rounded-lg border p-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    engravingOpacity > 0
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#c2bcb1] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title={
                    language === 'ru'
                      ? 'Сравнить с гравюрой Виолле-ле-Дюка'
                      : language === 'fr'
                        ? 'Comparer avec la gravure de Viollet-le-Duc'
                        : 'Compare with Viollet-le-Duc engraving'
                  }
                  aria-label={
                    language === 'ru'
                      ? 'Показать или скрыть наложение гравюры'
                      : language === 'fr'
                        ? 'Afficher ou masquer la superposition de la gravure'
                        : 'Toggle engraving overlay'
                  }
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={onToggleAutoOrbit}
                  aria-pressed={autoOrbit}
                  className={`flex items-center justify-center rounded-lg border p-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autoOrbit
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#c2bcb1] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title={t.dock.autoOrbitTooltip}
                  aria-label={t.dock.autoOrbitTooltip}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>

                <div className="hidden h-5 w-px bg-white/10 sm:block shrink-0 mx-0.5" />

                {/* Continuous time of day (night -> dawn -> day -> dusk -> night) */}
                <label
                  className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1"
                  title={t.dock.timeTooltip}
                >
                  <Sun className="w-3.5 h-3.5 text-[#a9a296] shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.005}
                    value={timeOfDay ?? 0.5}
                    onChange={(e) => onTimeChange(parseFloat(e.target.value))}
                    className="studio-slider w-16"
                    aria-label={t.dock.timeLabel}
                  />
                </label>

                {/* Subtle Wind Slider */}
                <label
                  className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1"
                  title={t.dock.windTooltip}
                >
                  <Wind className="w-3.5 h-3.5 text-[#a9a296] shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={windStrength}
                    onChange={(e) => onWindChange(parseFloat(e.target.value))}
                    className="studio-slider w-12"
                    aria-label={t.dock.windLabel}
                  />
                </label>

                <button
                  type="button"
                  onClick={onToggleAudio}
                  aria-pressed={audioEnabled}
                  className={`flex items-center justify-center rounded-lg border p-1.5 transition-colors shrink-0 cursor-pointer ${
                    audioEnabled
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#a9a296] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title={audioEnabled ? t.dock.audioOnTooltip : t.dock.audioOffTooltip}
                  aria-label={t.dock.audioAriaLabel}
                >
                  {audioEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Archival Engravings & Wikipedia Historical Chronicle Modal */}
      {archiveOpen && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center p-4 md:p-8"
          style={{ backgroundColor: 'rgba(8, 9, 11, 0.88)' }}
          onClick={() => setArchiveOpen(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-white/15 shadow-2xl"
            style={{ backgroundColor: '#141518' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#f5f2ec]">
                  {t.archiveModal.title}
                </h2>
                <p className="mt-0.5 text-xs text-[#9e978b]">{t.archiveModal.subtitle}</p>
              </div>

              <div className="flex items-center gap-3">
                {/* Modal Tab Switcher */}
                <div className="flex items-center gap-1 rounded-lg bg-white/[0.05] p-1">
                  <button
                    type="button"
                    onClick={() => setArchiveTab('plates')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      archiveTab === 'plates'
                        ? 'bg-[#c8a26a] text-[#141311]'
                        : 'text-[#c5bfb4] hover:text-white'
                    }`}
                  >
                    {t.archiveModal.tabPlates}
                  </button>
                  <button
                    type="button"
                    onClick={() => setArchiveTab('history')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      archiveTab === 'history'
                        ? 'bg-[#c8a26a] text-[#141311]'
                        : 'text-[#c5bfb4] hover:text-white'
                    }`}
                  >
                    {t.archiveModal.tabHistory}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setArchiveOpen(false)}
                  className="rounded-lg p-2 text-[#a8a298] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                  aria-label={t.archiveModal.closeAria}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Tab 1: Archival Plates & Drawings */}
            {archiveTab === 'plates' ? (
              <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
                <div className="flex items-center justify-center bg-[#0d0e10] p-4 lg:col-span-8 lg:p-6">
                  <img
                    src={activePlate.imagePath}
                    alt={activePlateText.title}
                    referrerPolicy="no-referrer"
                    className="max-h-[54vh] w-auto rounded-md border border-white/10 object-contain"
                  />
                </div>

                <div className="flex flex-col justify-between border-t border-white/10 p-5 lg:col-span-4 lg:border-l lg:border-t-0">
                  <div>
                    <div className="text-xs text-[#c8a26a] font-mono-tabular">
                      {t.archiveModal.plateCounterPrefix} 0{activePlateIdx + 1} / 0
                      {ARCHIVAL_PLATES.length} · {activePlateText.year}
                    </div>
                    <h3 className="font-display mt-1.5 text-xl font-semibold text-[#f5f2ec]">
                      {activePlateText.title}
                    </h3>
                    <div className="mt-1 text-xs text-[#9c9589]">{activePlateText.source}</div>
                    <p className="mt-4 text-sm leading-relaxed text-[#cfc9be]">
                      {activePlateText.description}
                    </p>
                  </div>

                  {/* Plate Selector Thumbnails */}
                  <div className="mt-6 border-t border-white/10 pt-4">
                    <div className="mb-2 text-[11px] text-[#9b958a]">
                      {t.archiveModal.selectPlateLabel}
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {ARCHIVAL_PLATES.map((plate, idx) => {
                        const pText = t.plates[plate.id] ?? plate;
                        return (
                          <button
                            key={plate.id}
                            type="button"
                            onClick={() => setActivePlateIdx(idx)}
                            className={`overflow-hidden rounded-md border transition-colors cursor-pointer ${
                              idx === activePlateIdx
                                ? 'border-[#c8a26a] ring-1 ring-[#c8a26a]'
                                : 'border-white/12 opacity-65 hover:opacity-100'
                            }`}
                            title={pText.title}
                          >
                            <img
                              src={plate.imagePath}
                              alt={pText.title}
                              referrerPolicy="no-referrer"
                              className="h-12 w-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Tab 2: Wikipedia-sourced Historical Overview, Specs, Timeline & Notable Figures */
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                <p className="text-sm leading-relaxed text-[#dad4c9] max-w-4xl">
                  {t.archiveModal.historyLead}
                </p>

                {/* Architectural Specifications Table */}
                <section>
                  <h3 className="font-display text-lg font-semibold text-[#f5f2ec] mb-3">
                    {t.archiveModal.specsTitle}
                  </h3>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {t.archiveModal.specs.map((spec) => (
                      <div
                        key={spec.label}
                        className="rounded-lg border border-white/10 bg-white/[0.025] px-3.5 py-2.5"
                      >
                        <div className="text-[11px] text-[#9e978b]">{spec.label}</div>
                        <div className="mt-0.5 text-xs font-medium text-[#eee9e0] font-mono-tabular">
                          {spec.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Two-Column Split: Timeline + Notable Historical Figures */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <section className="lg:col-span-7">
                    <h3 className="font-display text-lg font-semibold text-[#f5f2ec] mb-3">
                      {t.archiveModal.timelineTitle}
                    </h3>
                    <div className="space-y-3">
                      {t.archiveModal.timeline.map((item) => (
                        <div
                          key={item.year + item.title}
                          className="border-b border-white/8 pb-3 last:border-b-0"
                        >
                          <div className="flex items-baseline gap-2.5">
                            <span className="text-xs font-medium text-[#c8a26a] font-mono-tabular shrink-0">
                              {item.year}
                            </span>
                            <h4 className="text-sm font-medium text-[#f2eee7]">{item.title}</h4>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-[#bdb7ac]">
                            {item.detail}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <div className="lg:col-span-5 space-y-5">
                    <section>
                      <h3 className="font-display text-lg font-semibold text-[#f5f2ec] mb-3">
                        {t.archiveModal.notableTitle}
                      </h3>
                      <div className="divide-y divide-white/8 rounded-lg border border-white/10 bg-white/[0.02]">
                        {t.archiveModal.notableFigures.map((fig) => (
                          <div key={fig.name} className="px-3.5 py-2.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs font-medium text-[#f2eee7]">{fig.name}</span>
                              <span className="text-[11px] text-[#c8a26a] font-mono-tabular shrink-0">
                                {fig.year}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#a59f93]">{fig.role}</div>
                          </div>
                        ))}
                      </div>
                    </section>

                    <section className="rounded-lg border border-white/10 bg-white/[0.02] p-4">
                      <h3 className="font-display text-base font-semibold text-[#f5f2ec]">
                        {t.archiveModal.literatureTitle}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#c6c0b5]">
                        {t.archiveModal.literatureText}
                      </p>
                    </section>
                  </div>
                </div>

                {/* Sources and how the model compares with each */}
                <section>
                  <h3 className="font-display text-lg font-semibold text-[#f5f2ec] mb-3">
                    {t.archiveModal.sourcesTitle}
                  </h3>
                  <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                    {t.archiveModal.sources.map((src) => (
                      <li
                        key={src.url}
                        className="rounded-lg border border-white/10 bg-white/[0.025] px-3.5 py-2.5"
                      >
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-[#e6c48c] underline decoration-white/20 underline-offset-2 hover:text-[#f3d9a8]"
                        >
                          {src.ref}
                        </a>
                        <p className="mt-1 text-xs leading-relaxed text-[#bdb7ac]">{src.note}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            )}

            {/* Modal Footer with Source Attribution & GitHub Link */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-6 py-3 text-[11px] text-[#968f83]">
              <span>{t.archiveModal.wikiNote}</span>
              <a
                href={articlePath(language)}
                className="inline-flex items-center gap-1.5 text-[#c8a26a] hover:text-[#e6c48c] transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{ARTICLE_UI[language].link}</span>
              </a>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[#c8a26a] hover:text-[#e6c48c] transition-colors"
              >
                <GitHubIcon className="w-3.5 h-3.5" />
                <span>{t.header.githubLabel}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}
      {/* Subtle copyright credit in bottom-right corner */}
      <a
        href="https://kuzyak.in"
        target="_blank"
        rel="noopener noreferrer"
        className="pointer-events-auto fixed bottom-2.5 right-3.5 z-20 hidden sm:inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-mono-tabular text-[#9a9387]/80 transition-colors hover:text-[#c8a26a]"
        style={{ backgroundColor: 'rgba(14, 15, 18, 0.55)' }}
      >
        © kuzyak.in
      </a>
    </div>
  );
};
