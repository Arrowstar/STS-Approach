'use client';

import React, { useState } from 'react';
import { Check, Film, Loader2, RotateCcw, SlidersHorizontal, Trophy } from 'lucide-react';
import {
  MAX_PILOT_NAME_LENGTH,
  gradeAccentClass,
  statusBarColorClass,
  statusColorClass,
  validatePilotName,
} from '@/lib/leaderboard';
import type { BestScoreRecord, LandingScore } from '@/lib/types';
import { getRunwayConditionMeta } from '@/lib/weatherEffects';

export interface SavedLeaderboardConfirmation {
  entryId: number;
  pilotName: string;
  rank: number;
  siteShortCode: string;
}

interface ResultsModalProps {
  score: LandingScore;
  bestScore: BestScoreRecord;
  hasReplay: boolean;
  savedConfirmation: SavedLeaderboardConfirmation | null;
  onSaveToLeaderboard: (pilotName: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onOpenLeaderboard: (highlightEntryId?: number | null) => void;
  onReplay: () => void;
  onFlyAgain: () => void;
  onConfigure: () => void;
}

export default function ResultsModal({
  score,
  bestScore,
  hasReplay,
  savedConfirmation,
  onSaveToLeaderboard,
  onOpenLeaderboard,
  onReplay,
  onFlyAgain,
  onConfigure,
}: ResultsModalProps) {
  const [pilotName, setPilotName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const gradeColor = gradeAccentClass(score.grade);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePilotName(pilotName);
    if (!check.ok) {
      setSubmitError(check.error);
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await onSaveToLeaderboard(check.value);
      if (!res.ok) {
        setSubmitError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#05080d]/65">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="debrief-heading"
        className="flex w-full max-w-xl flex-col gap-4 rounded-xl border border-white/15 bg-[#080e16]/94 p-5 sm:p-6 max-h-[92vh] overflow-y-auto"
      >
        {/* Header Score Row */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex flex-col gap-1">
            <h2
              id="debrief-heading"
              className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#eef2f6] leading-none"
            >
              {score.ratingTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#cbd5e1] max-w-md mt-1">{score.summary}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#94a3b8] tabular-nums">
              {score.siteLabel && (
                <>
                  <span>
                    {score.siteLabel}
                    {(score.elevationFt ?? 0) > 100
                      ? ` (${Math.round(score.elevationFt!).toLocaleString('en-US')} ft)`
                      : ''}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>Rollout {Math.round(score.rolloutDistanceFt).toLocaleString('en-US')} ft</span>
              <span aria-hidden="true">·</span>
              <span>Duration {score.elapsedTimeS.toFixed(1)}s</span>
              <span aria-hidden="true">·</span>
              <span>{getRunwayConditionMeta(score.runwayCondition ?? 'dry').label} RWY</span>
              {bestScore.totalLandings > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Best {bestScore.bestTotal}/100</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end shrink-0">
            <span className={`font-display text-5xl font-bold leading-none ${gradeColor}`}>
              {score.grade}
            </span>
            <span className="mt-1 font-mono text-sm font-semibold text-[#eef2f6] tabular-nums">
              {score.total}/100
            </span>
          </div>
        </div>

        {/* Scored Touchdown Parameters */}
        {score.metrics.length > 0 && (
          <div className="flex flex-col gap-2.5">
            {score.metrics.map((m) => {
              const pct =
                m.maxPoints > 0 ? Math.max(0, Math.min(100, (m.points / m.maxPoints) * 100)) : 0;
              return (
                <div key={m.id} className="flex flex-col gap-1 text-xs sm:text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex flex-col">
                      <span className="font-medium text-[#eef2f6]">{m.label}</span>
                      <span className="font-mono text-[10.5px] text-[#94a3b8]">
                        Target {m.target}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 font-mono tabular-nums shrink-0">
                      <span
                        className={`text-xs sm:text-sm font-medium ${statusColorClass(m.status)}`}
                      >
                        {m.measured}
                      </span>
                      <span className="w-12 text-right text-xs text-[#cbd5e1]">
                        {m.points}/{m.maxPoints}
                      </span>
                    </div>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/8">
                    <div
                      className={`h-full rounded-full ${statusBarColorClass(m.status)}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Save to Site Leaderboard Form */}
        <div className="rounded-lg border border-white/10 bg-[#0b121c]/85 p-3.5">
          {savedConfirmation ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-[#eef2f6]">
                <Check className="h-4 w-4 shrink-0 text-[#3cff82]" aria-hidden="true" />
                <span>
                  Saved <span className="font-semibold">{savedConfirmation.pilotName}</span> as{' '}
                  <span className="font-mono font-semibold text-[#3cff82]">
                    #{savedConfirmation.rank}
                  </span>{' '}
                  on {savedConfirmation.siteShortCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenLeaderboard(savedConfirmation.entryId)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#3cff82]/45 bg-[#3cff82]/14 px-3 text-xs font-medium text-[#3cff82] hover:bg-[#3cff82]/22 transition-colors whitespace-nowrap"
              >
                <Trophy className="h-3.5 w-3.5" />
                <span>View Leaderboard</span>
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-2" noValidate>
              <label
                htmlFor="pilot-name-input"
                className="text-xs font-medium text-[#cbd5e1]"
              >
                Save score &amp; replay to leaderboard
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="pilot-name-input"
                  type="text"
                  maxLength={MAX_PILOT_NAME_LENGTH}
                  value={pilotName}
                  onChange={(e) => {
                    setPilotName(e.target.value);
                    if (submitError) setSubmitError(null);
                  }}
                  placeholder="Enter pilot name"
                  autoComplete="name"
                  disabled={submitting}
                  className="h-10 flex-1 rounded-md border border-white/15 bg-[#060b12] px-3 text-sm text-[#eef2f6] placeholder:text-[#64748b] focus:border-[#3cff82]/60 focus:outline-none focus:ring-2 focus:ring-[#3cff82]/25"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#3cff82] px-4 text-xs font-semibold text-[#06120c] hover:bg-[#69ff9e] disabled:opacity-65 transition-colors whitespace-nowrap"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Trophy className="h-3.5 w-3.5" />
                      <span>Save to Leaderboard</span>
                    </>
                  )}
                </button>
              </div>
              {submitError && (
                <p role="alert" className="text-xs text-[#fca5a5]">
                  {submitError}
                </p>
              )}
            </form>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {hasReplay && (
            <button
              type="button"
              onClick={onReplay}
              className="flex h-11 flex-1 min-w-[140px] items-center justify-center gap-2 rounded-lg border border-[#3cff82]/45 bg-[#3cff82]/14 px-4 text-sm font-medium text-[#3cff82] hover:bg-[#3cff82]/22 transition-colors whitespace-nowrap"
            >
              <Film className="h-4 w-4" />
              <span>Watch Replay</span>
            </button>
          )}
          <button
            type="button"
            data-start="true"
            onClick={onFlyAgain}
            className="flex h-11 flex-1 min-w-[120px] items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/6 px-4 text-sm font-medium text-[#eef2f6] hover:border-[#3cff82]/60 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Fly Again</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenLeaderboard(savedConfirmation?.entryId ?? null)}
            className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 px-3.5 text-sm font-medium text-[#cbd5e1] hover:text-white hover:border-white/35 transition-colors whitespace-nowrap"
          >
            <Trophy className="h-4 w-4" />
            <span>Board</span>
          </button>
          <button
            type="button"
            onClick={onConfigure}
            className="flex h-11 items-center justify-center gap-2 rounded-lg border border-white/15 px-3.5 text-sm font-medium text-[#cbd5e1] hover:text-white hover:border-white/35 transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Setup</span>
          </button>
        </div>
      </div>
    </div>
  );
}
