import React, { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudFog,
  Compass,
  Eye,
  EyeOff,
  Layers,
  Moon,
  RotateCw,
  Sunset,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  ARCHIVAL_PLATES,
  ARCHITECTURAL_HOTSPOTS,
  CAMERA_PRESETS,
  type ArchitecturalHotspot,
  type AtmosphereId,
  type CameraPresetId,
} from '../data/montfauconData';

interface PanoramaHUDProps {
  activeCamera: CameraPresetId | null;
  atmosphere: AtmosphereId;
  cutaway: boolean;
  autoOrbit: boolean;
  showHotspots: boolean;
  windStrength: number;
  audioEnabled: boolean;
  selectedHotspot: ArchitecturalHotspot | null;
  dockCollapsed: boolean;
  onSelectCamera: (id: CameraPresetId) => void;
  onSelectAtmosphere: (id: AtmosphereId) => void;
  onToggleCutaway: () => void;
  onToggleAutoOrbit: () => void;
  onToggleHotspots: () => void;
  onWindChange: (val: number) => void;
  onToggleAudio: () => void;
  onCloseHotspot: () => void;
  onToggleDock: () => void;
}

const ATMOSPHERE_OPTIONS: { id: AtmosphereId; label: string; icon: React.ReactNode }[] = [
  { id: 'overcast', label: 'Пасмурно', icon: <Cloud className="w-3.5 h-3.5" /> },
  { id: 'dusk', label: 'Закат', icon: <Sunset className="w-3.5 h-3.5" /> },
  { id: 'fog', label: 'Туман', icon: <CloudFog className="w-3.5 h-3.5" /> },
  { id: 'night', label: 'Ночь', icon: <Moon className="w-3.5 h-3.5" /> },
];

export const PanoramaHUD: React.FC<PanoramaHUDProps> = ({
  activeCamera,
  atmosphere,
  cutaway,
  autoOrbit,
  showHotspots,
  windStrength,
  audioEnabled,
  selectedHotspot,
  dockCollapsed,
  onSelectCamera,
  onSelectAtmosphere,
  onToggleCutaway,
  onToggleAutoOrbit,
  onToggleHotspots,
  onWindChange,
  onToggleAudio,
  onCloseHotspot,
  onToggleDock,
}) => {
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [activePlateIdx, setActivePlateIdx] = useState(0);

  const activePlate = ARCHIVAL_PLATES[activePlateIdx];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top Bar: Minimal editorial title on left + concise archival reference button on right */}
      <header className="flex items-start justify-between gap-4 px-5 pt-4 md:px-7 md:pt-5">
        <div
          className="pointer-events-auto rounded-lg border border-white/10 px-4 py-2.5"
          style={{ backgroundColor: 'rgba(14, 15, 18, 0.82)' }}
        >
          <h1 className="font-display text-xl font-semibold tracking-wide text-[#f2eee7] leading-none md:text-2xl">
            Монфокон
          </h1>
          <div className="mt-1 flex items-center gap-2 text-[11px] tracking-wide text-[#a9a296]">
            <span>Gibet de Montfaucon</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">ок. 1335–1760</span>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden sm:inline">Париж</span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleHotspots}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showHotspots
                ? 'border-[#c8a26a]/50 text-[#f2eee7]'
                : 'border-white/10 text-[#a9a296] hover:text-[#f2eee7]'
            }`}
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.84)' }}
            title="Показать или скрыть исторические метки на модели"
          >
            {showHotspots ? <Eye className="w-3.5 h-3.5 text-[#c8a26a]" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Метки ({ARCHITECTURAL_HOTSPOTS.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setArchiveOpen(true)}
            className="flex items-center gap-2 rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-[#eae6df] transition-colors hover:border-[#c8a26a]/50 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.84)' }}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#c8a26a]" />
            <span>Архив и чертежи</span>
          </button>
        </div>
      </header>

      {/* Active Hotspot Detail Card (anchored gently above the bottom dock when a pin is selected) */}
      {selectedHotspot && (
        <div className="pointer-events-none flex justify-center px-4 mb-2 mt-auto">
          <aside
            className="pointer-events-auto w-full max-w-lg rounded-xl border border-white/15 px-5 py-4 shadow-2xl"
            style={{ backgroundColor: 'rgba(14, 15, 18, 0.92)' }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#c8a26a]">
                  <span className="font-mono-tabular">0{selectedHotspot.index}.</span>
                  <span>{selectedHotspot.subtitle}</span>
                </div>
                <h2 className="font-display mt-0.5 text-xl font-semibold text-[#f5f2ec] leading-snug">
                  {selectedHotspot.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onCloseHotspot}
                className="rounded-md p-1.5 text-[#9c968b] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Закрыть описание"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-[#cfc9be]">
              {selectedHotspot.description}
            </p>
            {selectedHotspot.dimensions && (
              <div className="mt-3 border-t border-white/10 pt-2 text-[11px] text-[#9b9488] font-mono-tabular">
                {selectedHotspot.dimensions}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Mid-Screen Occlusion) */}
      <div className="pointer-events-none flex flex-col items-center px-3 pb-4 md:pb-5">
        {/* Collapse / Expand Zen Mode Tab */}
        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-md border border-white/12 px-3 py-1 text-[11px] font-medium text-[#c5bfb4] transition-colors hover:border-white/25 hover:text-white cursor-pointer"
          style={{ backgroundColor: 'rgba(14, 15, 18, 0.86)' }}
          title="Скрыть или показать панель управления (клавиша H)"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Панель управления</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Скрыть панель</span>
            </>
          )}
        </button>

        {/* Main Consolidated Dock */}
        <div
          className={`pointer-events-auto w-full max-w-[980px] overflow-hidden rounded-xl border border-white/12 transition-all duration-300 ease-out ${
            dockCollapsed
              ? 'max-h-0 translate-y-6 opacity-0 pointer-events-none border-transparent'
              : 'max-h-[260px] translate-y-0 opacity-100'
          }`}
          style={{ backgroundColor: 'rgba(14, 15, 18, 0.90)' }}
        >
          <div className="flex flex-col gap-2.5 px-3.5 py-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
            {/* Zone 1: Camera Panorama Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:pb-0">
              <Compass className="w-3.5 h-3.5 text-[#9a9387] shrink-0 mr-0.5 hidden sm:block" />
              <div className="flex items-center gap-1 rounded-lg bg-white/[0.04] p-1">
                {CAMERA_PRESETS.map((preset) => {
                  const isActive = activeCamera === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectCamera(preset.id)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-[#c8a26a] text-[#141311]'
                          : 'text-[#c9c3b8] hover:bg-white/[0.07] hover:text-white'
                      }`}
                      title={preset.label}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="hidden h-6 w-px bg-white/10 lg:block shrink-0" />

            {/* Zone 2: Atmosphere & Lighting Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-nowrap">
              <div className="flex items-center gap-1 rounded-lg bg-white/[0.04] p-1">
                {ATMOSPHERE_OPTIONS.map((opt) => {
                  const isActive = atmosphere === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectAtmosphere(opt.id)}
                      className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-white/15 text-white'
                          : 'text-[#a9a296] hover:bg-white/[0.06] hover:text-[#eae6df]'
                      }`}
                    >
                      {opt.icon}
                      <span className="hidden sm:inline">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="hidden h-6 w-px bg-white/10 xl:block shrink-0" />

              {/* Zone 3: Cutaway, Wind, Orbit, Audio */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleCutaway}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    cutaway
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#c2bcb1] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title="Показать сводчатый склеп-костницу внутри каменного цоколя"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Разрез</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleAutoOrbit}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    autoOrbit
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#c2bcb1] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title="Плавный круговой облёт памятника"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Облёт</span>
                </button>

                {/* Subtle Wind Slider */}
                <label
                  className="hidden sm:flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5"
                  title="Сила ветра на холме"
                >
                  <Wind className="w-3.5 h-3.5 text-[#a9a296] shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={windStrength}
                    onChange={(e) => onWindChange(parseFloat(e.target.value))}
                    className="studio-slider w-14"
                    aria-label="Сила ветра"
                  />
                </label>

                <button
                  type="button"
                  onClick={onToggleAudio}
                  className={`flex items-center justify-center rounded-lg border p-2 transition-colors shrink-0 cursor-pointer ${
                    audioEnabled
                      ? 'border-[#c8a26a]/60 bg-[#c8a26a]/18 text-[#f2dfbe]'
                      : 'border-white/10 bg-white/[0.03] text-[#a9a296] hover:bg-white/[0.08] hover:text-white'
                  }`}
                  title={audioEnabled ? 'Выключить звуки холма и ветра' : 'Включить звуки ветра и воронов'}
                  aria-label="Переключить звук"
                >
                  {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Archival Engravings & Viollet-le-Duc Drawings Lightbox Modal */}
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
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#f5f2ec]">
                  Исторические источники и чертежи Монфокона
                </h2>
                <p className="mt-0.5 text-xs text-[#9e978b]">
                  Реконструкция выполнена по архитектурным чертежам Эжена Виолле-ле-Дюка и гравюрам XIX века
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArchiveOpen(false)}
                className="rounded-lg p-2 text-[#a8a298] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Закрыть архив"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Plate Viewer Split */}
            <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
              <div className="flex items-center justify-center bg-[#0d0e10] p-4 lg:col-span-8 lg:p-6">
                <img
                  src={activePlate.imagePath}
                  alt={activePlate.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[54vh] w-auto rounded-md border border-white/10 object-contain"
                />
              </div>

              <div className="flex flex-col justify-between border-t border-white/10 p-5 lg:col-span-4 lg:border-l lg:border-t-0">
                <div>
                  <div className="text-xs text-[#c8a26a] font-mono-tabular">
                    Лист 0{activePlateIdx + 1} / 0{ARCHIVAL_PLATES.length} · {activePlate.year}
                  </div>
                  <h3 className="font-display mt-1.5 text-xl font-semibold text-[#f5f2ec]">
                    {activePlate.title}
                  </h3>
                  <div className="mt-1 text-xs text-[#9c9589]">{activePlate.source}</div>
                  <p className="mt-4 text-sm leading-relaxed text-[#cfc9be]">
                    {activePlate.description}
                  </p>
                </div>

                {/* Plate Selector Thumbnails */}
                <div className="mt-6 border-t border-white/10 pt-4">
                  <div className="mb-2 text-[11px] text-[#9b958a]">Выберите материал</div>
                  <div className="grid grid-cols-5 gap-2">
                    {ARCHIVAL_PLATES.map((plate, idx) => (
                      <button
                        key={plate.id}
                        type="button"
                        onClick={() => setActivePlateIdx(idx)}
                        className={`overflow-hidden rounded-md border transition-colors cursor-pointer ${
                          idx === activePlateIdx
                            ? 'border-[#c8a26a] ring-1 ring-[#c8a26a]'
                            : 'border-white/12 opacity-65 hover:opacity-100'
                        }`}
                        title={plate.title}
                      >
                        <img
                          src={plate.imagePath}
                          alt={plate.title}
                          referrerPolicy="no-referrer"
                          className="h-12 w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
