'use client';

import React, { useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  Crosshair,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  RotateCcw,
} from 'lucide-react';
import type { ReplayCameraMode } from './ShuttleCanvas';
import { TIME_OF_DAY_OPTIONS, type ReplayFrame, type TimeOfDayId } from '@/lib/types';

export interface ReplayOverlayMeta {
  pilotName: string;
  totalScore: number;
  grade: string;
  siteShortCode: string;
}

interface ReplayOverlayProps {
  playing: boolean;
  currentTime: number;
  maxTime: number;
  touchdownTime: number | null;
  speed: number;
  cameraMode: ReplayCameraMode;
  timeOfDay: TimeOfDayId;
  activeFrame: ReplayFrame | null;
  replayMeta?: ReplayOverlayMeta | null;
  backLabel?: string;
  onTimeOfDayChange: (tod: TimeOfDayId) => void;
  onTogglePlay: () => void;
  onScrub: (time: number) => void;
  onJumpTouchdown: () => void;
  onRestartReplay: () => void;
  onSpeedChange: (speed: number) => void;
  onCameraModeChange: (mode: ReplayCameraMode) => void;
  onBackToResults: () => void;
  onFlyAgain: () => void;
}

const SPEEDS = [0.25, 0.5, 1, 2, 4];
const CAMERAS: Array<{ id: ReplayCameraMode; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'tower', label: 'Tower' },
  { id: 'side', label: 'Side' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'orbit', label: 'Orbit' },
];

export default function ReplayOverlay({
  playing,
  currentTime,
  maxTime,
  touchdownTime,
  speed,
  cameraMode,
  timeOfDay,
  activeFrame,
  replayMeta = null,
  backLabel = 'Scores',
  onTimeOfDayChange,
  onTogglePlay,
  onScrub,
  onJumpTouchdown,
  onRestartReplay,
  onSpeedChange,
  onCameraModeChange,
  onBackToResults,
  onFlyAgain,
}: ReplayOverlayProps) {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const fmtTime = (t: number) => {
    const mins = Math.floor(t / 60);
    const secs = t % 60;
    return `${mins}:${secs.toFixed(1).padStart(4, '0')}`;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4">
      {/* Top bar: compact live telemetry readout + exit actions */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {replayMeta && (
            <div className="flex items-center gap-2 rounded-lg border border-[#3cff82]/35 bg-[#080e16]/88 px-3 py-2 font-mono text-xs tabular-nums text-[#eef2f6]">
              <span className="font-semibold text-[#eef2f6]">{replayMeta.pilotName}</span>
              <span aria-hidden="true" className="text-[#64748b]">·</span>
              <span className="text-[#3cff82] font-semibold">
                {replayMeta.totalScore}/100 ({replayMeta.grade})
              </span>
              <span aria-hidden="true" className="text-[#64748b]">·</span>
              <span className="text-[#94a3b8]">{replayMeta.siteShortCode}</span>
            </div>
          )}
          {activeFrame && cameraMode !== 'cockpit' && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-white/12 bg-[#080e16]/86 px-3 py-2 font-mono text-xs tabular-nums text-[#e2e8f0]">
              <span className="text-[#3cff82] font-semibold">{activeFrame.phase}</span>
              <span aria-hidden="true">·</span>
              <span>{Math.round(activeFrame.altFt).toLocaleString('en-US')} ft</span>
              <span aria-hidden="true">·</span>
              <span>{Math.round(activeFrame.keas)} KEAS</span>
              <span aria-hidden="true">·</span>
              <span className={activeFrame.sinkRateFps > 9.6 ? 'text-[#ef4444]' : ''}>
                -{Math.max(0, activeFrame.sinkRateFps).toFixed(1)} fps
              </span>
              <span aria-hidden="true">·</span>
              <span>{((activeFrame.roll * 180) / Math.PI).toFixed(1)}° bank</span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToResults}
            className="flex h-10 items-center gap-1.5 rounded-lg border border-white/15 bg-[#080e16]/86 px-3 text-xs font-medium text-[#eef2f6] hover:border-white/35 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{backLabel}</span>
          </button>
          <button
            type="button"
            onClick={onFlyAgain}
            className="flex h-10 items-center gap-1.5 rounded-lg border border-[#3cff82]/45 bg-[#3cff82]/16 px-3 text-xs font-medium text-[#3cff82] hover:bg-[#3cff82]/25 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Fly Again</span>
          </button>
        </div>
      </div>

      {/* Collapsible Unified Bottom Replay Dock */}
      <div className="flex flex-col items-center w-full">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1 flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/15 bg-[#080e16]/88 px-3 py-1 text-[11px] font-medium text-[#cbd5e1] hover:text-white transition-colors"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Show Replay Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto flex w-full max-w-4xl flex-col gap-3 rounded-xl border border-white/14 bg-[#080e16]/90 p-3 sm:p-4">
            {/* Scrubber Bar */}
            <div className="flex items-center gap-3">
              <span className="font-mono text-[11px] text-[#cbd5e1] tabular-nums w-12">
                {fmtTime(currentTime)}
              </span>
              <div className="relative flex-1 flex items-center">
                {touchdownTime !== null && maxTime > 0 && (
                  <div
                    style={{ left: `${Math.min(100, (touchdownTime / maxTime) * 100)}%` }}
                    title="Touchdown"
                    className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-0.5 bg-[#f5a623]"
                  />
                )}
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.1, maxTime)}
                  step={0.05}
                  value={Math.min(currentTime, maxTime)}
                  onChange={(e) => onScrub(Number(e.target.value))}
                  aria-label="Replay timeline scrubber"
                  className="sts-slider w-full"
                />
              </div>
              <span className="font-mono text-[11px] text-[#94a3b8] tabular-nums w-12 text-right">
                {fmtTime(maxTime)}
              </span>
            </div>

            {/* Playback Controls + Speed + 3D Camera Angles */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Transport */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onRestartReplay}
                  aria-label="Jump to start"
                  className="flex h-9 w-9 items-center justify-center rounded-md border border-white/15 bg-white/5 text-[#eef2f6] hover:border-white/35 transition-colors"
                >
                  <SkipBack className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlay}
                  aria-label={playing ? 'Pause replay' : 'Play replay'}
                  className="flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#3cff82] px-3.5 text-xs font-semibold text-[#06120c] hover:bg-[#69ff9e] transition-colors whitespace-nowrap"
                >
                  {playing ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </button>
                {touchdownTime !== null && (
                  <button
                    type="button"
                    onClick={onJumpTouchdown}
                    aria-label="Jump to touchdown"
                    className="flex h-9 items-center gap-1 rounded-md border border-[#f5a623]/45 bg-[#f5a623]/12 px-2.5 text-xs font-medium text-[#fde68a] hover:bg-[#f5a623]/22 transition-colors whitespace-nowrap"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>TD</span>
                  </button>
                )}
              </div>

              {/* Camera Views */}
              <div className="flex items-center gap-1 rounded-lg bg-[#0d1520] p-1 border border-white/8 overflow-x-auto">
                {CAMERAS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onCameraModeChange(c.id)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      cameraMode === c.id
                        ? 'bg-[#3cff82]/18 text-[#3cff82]'
                        : 'text-[#cbd5e1] hover:text-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {/* Playback Speed */}
              <div className="flex items-center gap-1">
                {SPEEDS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => onSpeedChange(sp)}
                    className={`rounded-md border px-2 py-1.5 font-mono text-[11px] tabular-nums whitespace-nowrap transition-colors ${
                      speed === sp
                        ? 'border-[#3cff82]/55 bg-[#3cff82]/15 text-[#3cff82]'
                        : 'border-white/10 text-[#94a3b8] hover:text-white'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>

              {/* Time of Day Lighting */}
              <div className="flex items-center gap-1 rounded-lg bg-[#0d1520] p-1 border border-white/8" role="group" aria-label="Time of day lighting">
                {TIME_OF_DAY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={timeOfDay === opt.id}
                    onClick={() => onTimeOfDayChange(opt.id)}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      timeOfDay === opt.id
                        ? 'bg-[#3cff82]/18 text-[#3cff82]'
                        : 'text-[#cbd5e1] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {cameraMode === 'orbit' && (
              <p className="text-center font-mono text-[11px] text-[#94a3b8]">
                Drag on the 3D scene to orbit around the Orbiter · Scroll to zoom
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
