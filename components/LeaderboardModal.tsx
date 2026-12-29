'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Film,
  Loader2,
  RefreshCw,
  Trophy,
  X,
} from 'lucide-react';
import {
  formatEntryDate,
  gradeAccentClass,
  statusBarColorClass,
  statusColorClass,
  type LeaderboardEntry,
  type LeaderboardEntryWithReplay,
} from '@/lib/leaderboard';
import { LANDING_SITE_LIST, getLandingSite } from '@/lib/sites';
import { formatMissionSummary } from '@/lib/menuTabs';
import type { SiteId } from '@/lib/types';

function formatConditionsForEntry(entry: LeaderboardEntry): string {
  const full = formatMissionSummary(
    entry.startPoint,
    entry.timeOfDay,
    entry.weather,
    entry.siteId
  );
  const sepIdx = full.indexOf(' · ');
  return sepIdx >= 0 ? full.slice(sepIdx + 3) : full;
}

interface LeaderboardModalProps {
  initialSiteId: SiteId;
  highlightEntryId?: number | null;
  onClose: () => void;
  onWatchReplay: (entry: LeaderboardEntryWithReplay) => void;
}

interface LeaderboardApiResponse {
  siteId: SiteId;
  entries: LeaderboardEntry[];
  siteCounts: Record<SiteId, number>;
  error?: string;
}

export default function LeaderboardModal({
  initialSiteId,
  highlightEntryId = null,
  onClose,
  onWatchReplay,
}: LeaderboardModalProps) {
  const [activeSiteId, setActiveSiteId] = useState<SiteId>(initialSiteId);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [siteCounts, setSiteCounts] = useState<Record<SiteId, number>>({
    ksc15: 0,
    ksc33: 0,
    edw22: 0,
    edw17: 0,
    wssh23: 0,
  });
  const [selectedId, setSelectedId] = useState<number | null>(highlightEntryId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingReplayId, setLoadingReplayId] = useState<number | null>(null);
  const [replayError, setReplayError] = useState<string | null>(null);

  const applyLoadedBoard = useCallback(
    (data: LeaderboardApiResponse, preferredId: number | null) => {
      setEntries(data.entries);
      setSiteCounts(data.siteCounts);
      if (preferredId && data.entries.some((e) => e.id === preferredId)) {
        setSelectedId(preferredId);
      } else {
        setSelectedId(data.entries[0]?.id ?? null);
      }
      setError(null);
      setLoading(false);
    },
    []
  );

  const loadSiteBoard = useCallback(
    async (siteId: SiteId, preferredId: number | null = null) => {
      setLoading(true);
      setError(null);
      setReplayError(null);
      try {
        const res = await fetch(`/api/leaderboard?siteId=${encodeURIComponent(siteId)}`, {
          cache: 'no-store',
        });
        const data = (await res.json()) as LeaderboardApiResponse;
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load leaderboard.');
        }
        applyLoadedBoard(data, preferredId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach leaderboard database.');
        setEntries([]);
        setSelectedId(null);
        setLoading(false);
      }
    },
    [applyLoadedBoard]
  );

  useEffect(() => {
    let cancelled = false;
    const preferredId = activeSiteId === initialSiteId ? highlightEntryId : null;
    fetch(`/api/leaderboard?siteId=${encodeURIComponent(activeSiteId)}`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        const data = (await res.json()) as LeaderboardApiResponse;
        if (!res.ok) throw new Error(data.error || 'Failed to load leaderboard.');
        return data;
      })
      .then((data) => {
        if (!cancelled) applyLoadedBoard(data, preferredId);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to reach leaderboard database.');
          setEntries([]);
          setSelectedId(null);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeSiteId, applyLoadedBoard, highlightEntryId, initialSiteId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleWatchReplay = async (entry: LeaderboardEntry) => {
    if (!entry.hasReplay) return;
    setLoadingReplayId(entry.id);
    setReplayError(null);
    try {
      const res = await fetch(`/api/leaderboard/${entry.id}`, { cache: 'no-store' });
      const data = (await res.json()) as { entry?: LeaderboardEntryWithReplay; error?: string };
      if (!res.ok || !data.entry) {
        throw new Error(data.error || 'Unable to load replay.');
      }
      if (data.entry.replayFrames.length < 2) {
        throw new Error('This entry does not have enough replay frames.');
      }
      onWatchReplay(data.entry);
    } catch (err) {
      setReplayError(err instanceof Error ? err.message : 'Unable to load replay.');
    } finally {
      setLoadingReplayId(null);
    }
  };

  const activeSite = getLandingSite(activeSiteId);
  const selectedEntry = entries.find((e) => e.id === selectedId) ?? entries[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-[#05080d]/72"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="leaderboard-heading"
        className="flex w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#080e16]/96 max-h-[90dvh]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 bg-[#0b121c] px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#3cff82]/35 bg-[#3cff82]/12 text-[#3cff82]">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="leaderboard-heading"
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#eef2f6] leading-none"
              >
                Flight Leaderboard
              </h2>
              <p className="mt-1 truncate font-mono text-[11px] text-[#94a3b8] tabular-nums">
                {activeSite.fullLabel} · {activeSite.elevationFt.toLocaleString('en-US')} ft MSL ·{' '}
                {activeSite.surfaceLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] text-[#cbd5e1] hover:border-white/35 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82]/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Landing Site Tabs */}
        <div
          role="tablist"
          aria-label="Leaderboard landing sites"
          className="grid grid-cols-5 border-b border-white/10 bg-[#0b121c]/65"
        >
          {LANDING_SITE_LIST.map((site) => {
            const active = site.id === activeSiteId;
            const count = siteCounts[site.id] ?? 0;
            return (
              <button
                key={site.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  if (site.id === activeSiteId) return;
                  setLoading(true);
                  setError(null);
                  setReplayError(null);
                  setActiveSiteId(site.id);
                }}
                className={`relative flex h-12 flex-col items-center justify-center px-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3cff82]/70 ${
                  active ? 'text-[#3cff82] bg-[#3cff82]/[0.06]' : 'text-[#94a3b8] hover:text-[#eef2f6]'
                }`}
              >
                <span className="text-[11px] sm:text-xs font-semibold tracking-wide whitespace-nowrap">
                  {site.shortCode}
                </span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">
                  {count} {count === 1 ? 'run' : 'runs'}
                </span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-[#3cff82]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto min-h-[340px]">
          {loading ? (
            <div className="flex h-full min-h-[340px] items-center justify-center gap-2.5 text-sm text-[#cbd5e1]">
              <Loader2 className="h-4 w-4 animate-spin text-[#3cff82]" aria-hidden="true" />
              <span>Loading {activeSite.shortCode} rankings...</span>
            </div>
          ) : error ? (
            <div className="flex h-full min-h-[340px] flex-col items-center justify-center gap-3 p-6 text-center">
              <AlertCircle className="h-6 w-6 text-[#ef4444]" aria-hidden="true" />
              <p className="text-sm text-[#eef2f6]">{error}</p>
              <button
                type="button"
                onClick={() => void loadSiteBoard(activeSiteId)}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/20 bg-white/5 px-4 text-xs font-medium text-[#eef2f6] hover:border-[#3cff82]/60 transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          ) : entries.length === 0 ? (
            <div className="flex h-full min-h-[340px] flex-col items-center justify-center gap-2 p-6 text-center">
              <Trophy className="h-7 w-7 text-[#64748b]" aria-hidden="true" />
              <p className="text-sm font-medium text-[#eef2f6]">
                No landings recorded for {activeSite.shortCode} yet
              </p>
              <p className="text-xs text-[#94a3b8]">
                Complete an approach and save your pilot name to claim #1.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] divide-y lg:divide-y-0 lg:divide-x divide-white/10">
              {/* Ranked List */}
              <div className="flex flex-col divide-y divide-white/8 max-h-[360px] lg:max-h-[480px] overflow-y-auto">
                {entries.map((entry) => {
                  const isSelected = selectedEntry?.id === entry.id;
                  const isHighlight = highlightEntryId === entry.id;
                  const rankColor =
                    entry.rank === 1
                      ? 'text-[#3cff82]'
                      : entry.rank === 2
                        ? 'text-[#e2e8f0]'
                        : entry.rank === 3
                          ? 'text-[#f5a623]'
                          : 'text-[#94a3b8]';

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(entry.id);
                        setReplayError(null);
                      }}
                      aria-pressed={isSelected}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3cff82]/70 ${
                        isSelected
                          ? 'bg-[#3cff82]/[0.09]'
                          : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <span
                        className={`w-8 shrink-0 font-mono text-sm font-bold tabular-nums ${rankColor}`}
                      >
                        #{entry.rank}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[#eef2f6]">
                            {entry.pilotName}
                          </span>
                          {isHighlight && (
                            <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wide text-[#3cff82]">
                              New
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-[#94a3b8] tabular-nums">
                          {formatConditionsForEntry(entry)} · {formatEntryDate(entry.createdAt)}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3 font-mono tabular-nums">
                        <span
                          className={`text-base font-bold leading-none ${gradeAccentClass(entry.grade)}`}
                        >
                          {entry.grade}
                        </span>
                        <span className="w-12 text-right text-sm font-semibold text-[#eef2f6]">
                          {entry.totalScore}
                          <span className="text-[10px] font-normal text-[#64748b]">/100</span>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Entry Score Breakdown & Replay */}
              {selectedEntry && (
                <div className="flex flex-col gap-4 p-4 sm:p-5 bg-[#0a111b]/65">
                  <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-mono text-[11px] text-[#94a3b8] tabular-nums">
                        <span>Rank #{selectedEntry.rank}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatEntryDate(selectedEntry.createdAt)}</span>
                      </div>
                      <h3 className="mt-1 truncate font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#eef2f6] leading-tight">
                        {selectedEntry.pilotName}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#cbd5e1]">
                        {selectedEntry.ratingTitle}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-[#94a3b8] tabular-nums">
                        <span>{formatConditionsForEntry(selectedEntry)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Rollout {Math.round(selectedEntry.rolloutDistanceFt).toLocaleString('en-US')} ft
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{selectedEntry.elapsedTimeS.toFixed(1)}s</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end">
                      <span
                        className={`font-display text-5xl font-bold leading-none ${gradeAccentClass(selectedEntry.grade)}`}
                      >
                        {selectedEntry.grade}
                      </span>
                      <span className="mt-1 font-mono text-sm font-semibold text-[#eef2f6] tabular-nums">
                        {selectedEntry.totalScore}/100
                      </span>
                    </div>
                  </div>

                  {/* Score Components Breakdown */}
                  <div className="flex flex-col gap-2.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
                      Score Breakdown
                    </span>
                    {selectedEntry.metrics.length > 0 ? (
                      <div className="flex flex-col gap-2.5">
                        {selectedEntry.metrics.map((m) => {
                          const pct = m.maxPoints > 0 ? Math.max(0, Math.min(100, (m.points / m.maxPoints) * 100)) : 0;
                          return (
                            <div key={m.id} className="flex flex-col gap-1">
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-medium text-[#eef2f6] truncate">{m.label}</span>
                                <div className="flex shrink-0 items-baseline gap-2.5 font-mono tabular-nums">
                                  <span className={`text-[11.5px] font-medium whitespace-nowrap ${statusColorClass(m.status)}`}>
                                    {m.measured}
                                  </span>
                                  <span className="w-10 text-right text-[11px] text-[#cbd5e1] whitespace-nowrap">
                                    {m.points}/{m.maxPoints}
                                  </span>
                                </div>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${statusBarColorClass(m.status)}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="font-mono text-[10px] text-[#64748b] tabular-nums">
                                Target {m.target}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-[#94a3b8]">
                        No touchdown telemetry recorded for this attempt.
                      </p>
                    )}
                  </div>

                  {replayError && (
                    <p
                      role="alert"
                      className="rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 px-3 py-2 text-xs text-[#fecaca]"
                    >
                      {replayError}
                    </p>
                  )}

                  {/* Watch 3D Replay CTA */}
                  <div className="mt-auto pt-1">
                    {selectedEntry.hasReplay ? (
                      <button
                        type="button"
                        disabled={loadingReplayId === selectedEntry.id}
                        onClick={() => void handleWatchReplay(selectedEntry)}
                        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#3cff82] px-4 text-sm font-semibold text-[#06120c] hover:bg-[#69ff9e] disabled:opacity-65 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3cff82] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a111b]"
                      >
                        {loadingReplayId === selectedEntry.id ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Loading Replay...</span>
                          </>
                        ) : (
                          <>
                            <Film className="h-4 w-4" />
                            <span>Watch 3D Replay</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <div className="flex h-11 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] px-4 text-xs text-[#94a3b8]">
                        Replay unavailable for this entry
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
