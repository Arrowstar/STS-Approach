'use client';

import React from 'react';
import { Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  MAX_SENSITIVITY_PCT,
  MIN_SENSITIVITY_PCT,
  sensitivityLabel,
} from '@/lib/controlSensitivity';
import { TIME_OF_DAY_OPTIONS, type RunwayConditionId, type TimeOfDayId } from '@/lib/types';
import { RUNWAY_CONDITIONS } from '@/lib/weatherEffects';

interface PauseModalProps {
  siteLabel?: string;
  timeOfDay: TimeOfDayId;
  runwayCondition: RunwayConditionId;
  touchSensitivity: number;
  onTimeOfDayChange: (tod: TimeOfDayId) => void;
  onRunwayConditionChange: (cond: RunwayConditionId) => void;
  onTouchSensitivityChange: (pct: number) => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export default function PauseModal({
  siteLabel,
  timeOfDay,
  runwayCondition,
  touchSensitivity,
  onTimeOfDayChange,
  onRunwayConditionChange,
  onTouchSensitivityChange,
  onResume,
  onRestart,
  onTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#05080d]/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="flex w-full max-w-xs flex-col gap-3 rounded-xl border border-white/15 bg-[#080e16]/94 p-6"
      >
        <div>
          <h2
            id="pause-title"
            className="font-display text-3xl font-bold tracking-tight text-[#eef2f6]"
          >
            Simulation Paused
          </h2>
          {siteLabel && (
            <p className="mt-0.5 font-mono text-[11px] text-[#94a3b8]">{siteLabel}</p>
          )}
        </div>

        <div className="flex flex-col gap-1.5 border-t border-white/10 pt-3">
          <span className="text-xs text-[#cbd5e1]">Time of Day</span>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Time of day lighting">
            {TIME_OF_DAY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={timeOfDay === opt.id}
                onClick={() => onTimeOfDayChange(opt.id)}
                className={`rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                  timeOfDay === opt.id
                    ? 'border-[#3cff82]/55 bg-[#3cff82]/14 text-[#3cff82]'
                    : 'border-white/12 bg-white/[0.03] text-[#cbd5e1] hover:border-white/30'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 border-t border-white/10 pt-3">
          <span className="text-xs text-[#cbd5e1]">Runway Surface</span>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Runway surface condition">
            {RUNWAY_CONDITIONS.map((cond) => (
              <button
                key={cond.id}
                type="button"
                aria-pressed={runwayCondition === cond.id}
                onClick={() => onRunwayConditionChange(cond.id)}
                className={`rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                  runwayCondition === cond.id
                    ? 'border-[#3cff82]/55 bg-[#3cff82]/14 text-[#3cff82]'
                    : 'border-white/12 bg-white/[0.03] text-[#cbd5e1] hover:border-white/30'
                }`}
              >
                {cond.shortLabel}
              </button>
            ))}
          </div>
        </div>

        <label className="flex flex-col gap-1.5 border-y border-white/10 py-3">
          <div className="flex items-center justify-between text-xs text-[#cbd5e1]">
            <span>Touch Sensitivity</span>
            <span className="font-mono text-[11px] text-[#3cff82] tabular-nums">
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

        <button
          type="button"
          onClick={onResume}
          className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#3cff82] px-4 text-sm font-semibold text-[#06120c] hover:bg-[#69ff9e] transition-colors"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Resume</span>
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/18 bg-white/5 px-4 text-sm font-medium text-[#eef2f6] hover:border-white/35 transition-colors"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Restart Approach</span>
        </button>
        <button
          type="button"
          onClick={onTitle}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/12 px-4 text-sm font-medium text-[#cbd5e1] hover:text-white transition-colors"
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span>Mission Setup</span>
        </button>
      </div>
    </div>
  );
}
