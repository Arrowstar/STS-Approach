'use client';

import React, { useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Cloud,
  Eye,
  Moon,
  Play,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Sunset,
  Trophy,
  Wind,
} from 'lucide-react';
import {
  TIME_OF_DAY_OPTIONS,
  WEATHER_PRESETS,
  type BestScoreRecord,
  type RunwayConditionId,
  type SiteId,
  type StartPointId,
  type TimeOfDayId,
  type WeatherConfig,
  type WeatherPresetId,
} from '@/lib/types';
import { LANDING_SITE_LIST, getLandingSite } from '@/lib/sites';
import { MS_TO_KT, RHO_0, airDensityAtAltitude, keasToTas } from '@/lib/shuttlePhysics';
import {
  RUNWAY_CONDITIONS,
  getRunwayConditionMeta,
  inferRunwayConditionFromPrecip,
} from '@/lib/weatherEffects';
import {
  MAX_SENSITIVITY_PCT,
  MIN_SENSITIVITY_PCT,
  sensitivityLabel,
} from '@/lib/controlSensitivity';
import {
  KEYBOARD_BINDINGS,
  MENU_TABS,
  formatMissionSummary,
  nextMenuTabForKey,
  type MenuTabId,
} from '@/lib/menuTabs';

interface TitleOverlayProps {
  siteId: SiteId;
  startPoint: StartPointId;
  timeOfDay: TimeOfDayId;
  weather: WeatherConfig;
  showHacGuide: boolean;
  touchSensitivity: number;
  bestScore: BestScoreRecord;
  onSiteChange: (s: SiteId) => void;
  onStartPointChange: (sp: StartPointId) => void;
  onTimeOfDayChange: (tod: TimeOfDayId) => void;
  onWeatherChange: (w: WeatherConfig) => void;
  onShowHacGuideChange: (v: boolean) => void;
  onTouchSensitivityChange: (pct: number) => void;
  onStart: () => void;
  onOpenLeaderboard: () => void;
}

const TIME_ICONS: Record<TimeOfDayId, React.ComponentType<{ className?: string }>> = {
  day: Sun,
  dusk: Sunset,
  night: Moon,
  dawn: Sunrise,
};

export default function TitleOverlay({
  siteId,
  startPoint,
  timeOfDay,
  weather,
  showHacGuide,
  touchSensitivity,
  bestScore,
  onSiteChange,
  onStartPointChange,
  onTimeOfDayChange,
  onWeatherChange,
  onShowHacGuideChange,
  onTouchSensitivityChange,
  onStart,
  onOpenLeaderboard,
}: TitleOverlayProps) {
  const [activeTab, setActiveTab] = useState<MenuTabId>('flight');
  const tabRefs = useRef<Partial<Record<MenuTabId, HTMLButtonElement | null>>>({});

  const selectPreset = (presetId: Exclude<WeatherPresetId, 'custom'>) => {
    onWeatherChange({ ...WEATHER_PRESETS[presetId].config });
  };

  const updateWeatherField = <K extends keyof WeatherConfig>(field: K, value: WeatherConfig[K]) => {
    onWeatherChange({ ...weather, preset: 'custom', [field]: value });
  };

  const updatePrecipitation = (pct: number) => {
    const inferred = inferRunwayConditionFromPrecip(pct);
    const nextCondition: RunwayConditionId =
      weather.runwayCondition === 'standing' && pct >= 40 ? 'standing' : inferred;
    onWeatherChange({
      ...weather,
      preset: 'custom',
      precipitation: pct,
      runwayCondition: nextCondition,
    });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentId: MenuTabId) => {
    const nextTab = nextMenuTabForKey(currentId, e.key);
    if (!nextTab) return;
    e.preventDefault();
    setActiveTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  const activeSite = getLandingSite(siteId);
  const siteRho = airDensityAtAltitude(activeSite.elevationM);
  const densityPct = Math.round((siteRho / RHO_0) * 100);
  const approachTasKt = Math.round(keasToTas(195, activeSite.elevationM) * MS_TO_KT);
  const missionSummary = formatMissionSummary(startPoint, timeOfDay, weather, siteId);

  return (
    <MotionConfig reducedMotion="user">
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 lg:p-10">
        {/* Subtle scrim on left/bottom for legibility against bright Florida skies */}
        <div
          className="pointer-events-none fixed inset-0 bg-gradient-to-r from-[#060a10]/82 via-[#060a10]/36 to-transparent"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#060a10]/76 to-transparent"
          aria-hidden="true"
        />

        {/* Top Title Lockup + Tabbed Mission Configuration */}
        <div className="relative z-10 flex w-full max-w-[440px] flex-col gap-5">
          <div className="flex items-center gap-3.5">
            {/* Bespoke inline SVG delta-wing Orbiter crest */}
            <svg viewBox="0 0 44 44" className="h-11 w-11 shrink-0" aria-hidden="true">
              <rect
                x="1"
                y="1"
                width="42"
                height="42"
                rx="10"
                fill="rgba(8,14,22,0.88)"
                stroke="rgba(60,255,130,0.45)"
                strokeWidth="1.5"
              />
              <path
                d="M22 7 L25 17 L35 31 L35 34 L25 32 L25 36 L19 36 L19 32 L9 34 L9 31 L19 17 Z"
                fill="none"
                stroke="#eef2f6"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <line x1="22" y1="11" x2="22" y2="33" stroke="#3cff82" strokeWidth="1.4" />
            </svg>
            <div>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#eef2f6] leading-none text-balance">
                STS Approach
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#cbd5e1]">
                {activeSite.fullLabel}
              </p>
            </div>
          </div>

          {/* Solid translucent aerospace panel (no backdrop-blur over live WebGL) */}
          <div className="pointer-events-auto flex flex-col overflow-hidden rounded-xl border border-white/12 bg-[#080e16]/90">
            {/* Segmented Tab Bar */}
            <div
              role="tablist"
              aria-label="Mission setup"
              className="grid grid-cols-3 border-b border-white/10 bg-[#0b121c]"
            >
              {MENU_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[tab.id] = el;
                    }}
                    id={`menu-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls={`menu-panel-${tab.id}`}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, tab.id)}
                    className={`relative flex h-11 items-center justify-center px-3 text-xs font-semibold tracking-wide whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3cff82]/70 ${
                      isActive ? 'text-[#3cff82]' : 'text-[#94a3b8] hover:text-[#eef2f6]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {isActive && (
                      <motion.span
                        layoutId="menu-tab-indicator"
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-[#3cff82]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Tab Panel Body */}
            <div className="min-h-[268px] max-h-[calc(100dvh-260px)] overflow-y-auto p-4 sm:p-5">
              <AnimatePresence mode="wait" initial={false}>
                {activeTab === 'flight' && (
                  <motion.div
                    key="flight"
                    id="menu-panel-flight"
                    role="tabpanel"
                    aria-labelledby="menu-tab-flight"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    className="flex min-h-[228px] flex-col justify-between gap-3.5"
                  >
                    {/* Landing Site */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#94a3b8]">Landing Site</span>
                        <span className="font-mono text-[10.5px] text-[#94a3b8] tabular-nums">
                          {activeSite.elevationFt.toLocaleString('en-US')} ft · {densityPct}% ρ
                        </span>
                      </div>
                      <div
                        className="grid grid-cols-5 gap-1"
                        role="group"
                        aria-label="Landing site"
                      >
                        {LANDING_SITE_LIST.map((s) => {
                          const active = siteId === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => onSiteChange(s.id)}
                              className={`flex h-10 flex-col items-center justify-center rounded-md border px-1 text-[10.5px] font-semibold leading-tight whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82]/70 ${
                                active
                                  ? 'border-[#3cff82]/55 bg-[#3cff82]/16 text-[#3cff82]'
                                  : 'border-white/12 bg-white/[0.03] text-[#cbd5e1] hover:border-white/30'
                              }`}
                            >
                              <span>{s.shortCode}</span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="font-mono text-[10.5px] text-[#94a3b8] tabular-nums">
                        {activeSite.surfaceLabel} · 195 KEAS → {approachTasKt} KTAS
                      </p>
                    </div>

                    {/* Starting Point */}
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs font-medium text-[#94a3b8]">Starting Point</span>
                      <div
                        className="grid grid-cols-2 gap-1.5 rounded-lg border border-white/8 bg-[#0d1520] p-1"
                        role="group"
                        aria-label="Starting point"
                      >
                        <button
                          type="button"
                          aria-pressed={startPoint === 'hac'}
                          onClick={() => onStartPointChange('hac')}
                          className={`rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82]/70 ${
                            startPoint === 'hac'
                              ? 'border border-[#3cff82]/45 bg-[#3cff82]/16 text-[#3cff82]'
                              : 'border border-transparent text-[#cbd5e1] hover:text-white'
                          }`}
                        >
                          HAC Entry
                        </button>
                        <button
                          type="button"
                          aria-pressed={startPoint === 'final'}
                          onClick={() => onStartPointChange('final')}
                          className={`rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82]/70 ${
                            startPoint === 'final'
                              ? 'border border-[#3cff82]/45 bg-[#3cff82]/16 text-[#3cff82]'
                              : 'border border-transparent text-[#cbd5e1] hover:text-white'
                          }`}
                        >
                          Final Approach
                        </button>
                      </div>
                      <p className="font-mono text-[11px] text-[#94a3b8] tabular-nums">
                        {startPoint === 'hac'
                          ? `12,300 ft AGL · 110° right turn onto ${activeSite.runwayName}`
                          : '6,500 ft AGL · 4.0 NM aligned on 19° glideslope'}
                      </p>
                    </div>

                    {/* Time of Day */}
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-medium text-[#94a3b8]">Time of Day</span>
                      <div
                        className="grid grid-cols-4 gap-1.5"
                        role="group"
                        aria-label="Time of day lighting"
                      >
                        {TIME_OF_DAY_OPTIONS.map((opt) => {
                          const Icon = TIME_ICONS[opt.id];
                          const active = timeOfDay === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => onTimeOfDayChange(opt.id)}
                              className={`flex h-10 items-center justify-center gap-1.5 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82]/70 ${
                                active
                                  ? 'border-[#3cff82]/55 bg-[#3cff82]/14 text-[#3cff82]'
                                  : 'border-white/12 bg-white/[0.03] text-[#cbd5e1] hover:border-white/30'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" />
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="font-mono text-[11px] text-[#94a3b8] tabular-nums">
                        {activeSite.biome === 'mojave'
                          ? timeOfDay === 'day'
                            ? 'High-desert Mojave sun · 15:20 PDT'
                            : timeOfDay === 'dusk'
                              ? 'Sunset behind Tehachapi peaks · 19:48 PDT'
                              : timeOfDay === 'dawn'
                                ? 'First light over Rogers Dry Lake · 06:15 PDT'
                                : 'Clear Mojave desert night · 22:30 PDT'
                          : activeSite.biome === 'gypsum'
                            ? timeOfDay === 'day'
                              ? 'Tularosa Basin high-alt sun · 15:20 MDT'
                              : timeOfDay === 'dusk'
                                ? 'Alpenglow on San Andres peaks · 19:45 MDT'
                                : timeOfDay === 'dawn'
                                  ? 'Dawn over Sacramento range · 06:20 MDT'
                                  : 'High-basin starfield night · 22:30 MDT'
                            : TIME_OF_DAY_OPTIONS.find((o) => o.id === timeOfDay)?.description}
                      </p>
                    </div>

                    {/* Quiet read-only weather snapshot with jump action */}
                    <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[#94a3b8] tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Cloud className="h-3 w-3 shrink-0" /> {weather.cloudCover}%
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Wind className="h-3 w-3 shrink-0" />{' '}
                          {String(weather.windDirectionDeg).padStart(3, '0')}°/{weather.windSpeedKt}kt
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Eye className="h-3 w-3 shrink-0" /> {weather.visibilityNm.toFixed(1)} NM
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('weather')}
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#3cff82] hover:text-[#86efac] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82]/70 rounded"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        <span>Adjust</span>
                      </button>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'weather' && (
                  <motion.div
                    key="weather"
                    id="menu-panel-weather"
                    role="tabpanel"
                    aria-labelledby="menu-tab-weather"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-col gap-3.5"
                  >
                    {/* Weather Presets */}
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs font-medium text-[#94a3b8]">Conditions</span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {(
                          Object.keys(WEATHER_PRESETS) as Array<Exclude<WeatherPresetId, 'custom'>>
                        ).map((key) => {
                          const preset = WEATHER_PRESETS[key];
                          const active = weather.preset === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              aria-pressed={active}
                              onClick={() => selectPreset(key)}
                              className={`h-9 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82]/70 ${
                                active
                                  ? 'border-[#3cff82]/55 bg-[#3cff82]/14 text-[#3cff82]'
                                  : 'border-white/12 bg-white/[0.03] text-[#cbd5e1] hover:border-white/30'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Runway Surface */}
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs font-medium text-[#94a3b8]">Runway Surface</span>
                      <div
                        className="grid grid-cols-4 gap-1.5"
                        role="group"
                        aria-label="Runway surface condition"
                      >
                        {RUNWAY_CONDITIONS.map((cond) => {
                          const active = (weather.runwayCondition ?? 'dry') === cond.id;
                          return (
                            <button
                              key={cond.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => updateWeatherField('runwayCondition', cond.id)}
                              className={`h-9 rounded-md border px-2 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82]/70 ${
                                active
                                  ? 'border-[#3cff82]/55 bg-[#3cff82]/14 text-[#3cff82]'
                                  : 'border-white/12 bg-white/[0.03] text-[#cbd5e1] hover:border-white/30'
                              }`}
                            >
                              {cond.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                      <p className="font-mono text-[11px] text-[#94a3b8]">
                        {getRunwayConditionMeta(weather.runwayCondition ?? 'dry').description}
                      </p>
                    </div>

                    {/* Compact 2-column Fine-Tuning Sliders */}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-white/10 pt-3">
                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between font-mono text-[11px] text-[#cbd5e1] tabular-nums">
                          <span>Clouds</span>
                          <span>{weather.cloudCover}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={weather.cloudCover}
                          onChange={(e) => updateWeatherField('cloudCover', Number(e.target.value))}
                          aria-label="Cloud cover percentage"
                          className="sts-slider w-full"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between font-mono text-[11px] text-[#cbd5e1] tabular-nums">
                          <span>Rain</span>
                          <span>{weather.precipitation ?? 0}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={weather.precipitation ?? 0}
                          onChange={(e) => updatePrecipitation(Number(e.target.value))}
                          aria-label="Precipitation intensity"
                          className="sts-slider w-full"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between font-mono text-[11px] text-[#cbd5e1] tabular-nums">
                          <span>Wind</span>
                          <span>{weather.windSpeedKt} kt</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={35}
                          value={weather.windSpeedKt}
                          onChange={(e) => updateWeatherField('windSpeedKt', Number(e.target.value))}
                          aria-label="Wind speed in knots"
                          className="sts-slider w-full"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between font-mono text-[11px] text-[#cbd5e1] tabular-nums">
                          <span>Direction</span>
                          <span>{String(weather.windDirectionDeg).padStart(3, '0')}°</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={355}
                          step={5}
                          value={weather.windDirectionDeg}
                          onChange={(e) =>
                            updateWeatherField('windDirectionDeg', Number(e.target.value))
                          }
                          aria-label="Wind direction in degrees"
                          className="sts-slider w-full"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between font-mono text-[11px] text-[#cbd5e1] tabular-nums">
                          <span>Gusts</span>
                          <span>+{weather.gustIntensityKt} kt</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={20}
                          value={weather.gustIntensityKt}
                          onChange={(e) =>
                            updateWeatherField('gustIntensityKt', Number(e.target.value))
                          }
                          aria-label="Wind gust intensity in knots"
                          className="sts-slider w-full"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <div className="flex justify-between font-mono text-[11px] text-[#cbd5e1] tabular-nums">
                          <span>Visibility</span>
                          <span>{weather.visibilityNm.toFixed(1)} NM</span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={15}
                          step={0.5}
                          value={weather.visibilityNm}
                          onChange={(e) =>
                            updateWeatherField('visibilityNm', Number(e.target.value))
                          }
                          aria-label="Visibility in nautical miles"
                          className="sts-slider w-full"
                        />
                      </label>
                    </div>
                  </motion.div>
                )}

                {activeTab === 'controls' && (
                  <motion.div
                    key="controls"
                    id="menu-panel-controls"
                    role="tabpanel"
                    aria-labelledby="menu-tab-controls"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-col gap-4"
                  >
                    {/* 3D Guidance Corridor Toggle */}
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <div className="flex flex-col">
                        <span className="text-xs font-medium text-[#eef2f6]">
                          Show 3D HAC guidance path
                        </span>
                        <span className="text-[11px] text-[#94a3b8]">
                          Draws the approach corridor toward {activeSite.runwayName}
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={showHacGuide}
                        onChange={(e) => onShowHacGuideChange(e.target.checked)}
                        className="h-4 w-4 shrink-0 accent-[#3cff82]"
                      />
                    </label>

                    {/* Touch Control Sensitivity */}
                    <label className="flex flex-col gap-1.5 border-t border-white/10 pt-3">
                      <div className="flex items-center justify-between text-xs text-[#cbd5e1]">
                        <span>Touch Control Sensitivity</span>
                        <span className="font-mono text-[11px] text-[#94a3b8] tabular-nums">
                          {touchSensitivity}% · {sensitivityLabel(touchSensitivity)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={MIN_SENSITIVITY_PCT}
                        max={MAX_SENSITIVITY_PCT}
                        step={5}
                        value={touchSensitivity}
                        onChange={(e) => onTouchSensitivityChange(Number(e.target.value))}
                        aria-label="Touch control sensitivity"
                        className="sts-slider w-full"
                      />
                    </label>

                    {/* Clean 2-column Keybindings Reference */}
                    <div className="border-t border-white/10 pt-3">
                      <span className="mb-2.5 block text-xs font-medium text-[#94a3b8]">
                        Keyboard Controls
                      </span>
                      <div className="grid grid-cols-2 gap-y-2 font-mono text-[11px]">
                        {KEYBOARD_BINDINGS.map((b, idx) => (
                          <div
                            key={b.keys}
                            className={`flex items-center gap-2.5 ${
                              idx % 2 === 0
                                ? 'pr-4 border-r border-white/10'
                                : 'pl-4'
                            }`}
                          >
                            <span className="w-[52px] shrink-0 text-[#eef2f6] whitespace-nowrap">
                              {b.keys}
                            </span>
                            <span className="text-[#94a3b8] truncate">{b.action}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Persistent Panel Footer */}
            <div className="flex flex-col gap-2.5 border-t border-white/10 bg-[#0b121c]/80 px-4 py-3.5 sm:px-5">
              <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#94a3b8] tabular-nums">
                <span className="truncate">{missionSummary}</span>
                {bestScore.totalLandings > 0 && (
                  <span className="shrink-0 whitespace-nowrap text-[#cbd5e1]">
                    Best {bestScore.bestTotal}/100 ({bestScore.bestGrade})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-start="true"
                  onClick={onStart}
                  className="flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-[#3cff82] px-5 text-sm font-semibold text-[#06120c] hover:bg-[#69ff9e] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b121c]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Start Approach</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenLeaderboard}
                  aria-label="Open leaderboard"
                  className="flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3.5 text-xs font-semibold text-[#eef2f6] hover:border-[#3cff82]/55 hover:text-[#3cff82] transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82]/70"
                >
                  <Trophy className="h-4 w-4" aria-hidden="true" />
                  <span>Board</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom flat inline control hint line */}
        <div className="relative z-10 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-[#cbd5e1]/85">
          <span>Enter Start</span>
          <span aria-hidden="true">·</span>
          <span>W/S Pitch</span>
          <span aria-hidden="true">·</span>
          <span>A/D Roll</span>
          <span aria-hidden="true">·</span>
          <span>G Gear</span>
          <span aria-hidden="true">·</span>
          <span>C Chute</span>
          <span aria-hidden="true">·</span>
          <span>B Brakes</span>
        </div>
      </div>
    </MotionConfig>
  );
}
