'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import ShuttleCanvas, { type HudLiveSnapshot, type ReplayCameraMode } from './ShuttleCanvas';
import ShuttleHud, { type ShuttleHudHandle } from './ShuttleHud';
import TouchControls from './TouchControls';
import TitleOverlay from './TitleOverlay';
import ResultsModal, { type SavedLeaderboardConfirmation } from './ResultsModal';
import ReplayOverlay, { type ReplayOverlayMeta } from './ReplayOverlay';
import PauseModal from './PauseModal';
import LeaderboardModal from './LeaderboardModal';
import type { ShuttleAudioEngine } from '@/lib/audioEngine';
import type { LeaderboardEntryWithReplay } from '@/lib/leaderboard';
import { evaluateLandingScore, loadBestScore, saveBestScore } from '@/lib/scoring';
import {
  DEFAULT_SENSITIVITY_PCT,
  loadTouchSensitivity,
  saveTouchSensitivity,
} from '@/lib/controlSensitivity';
import { combineYawInputs } from '@/lib/touchControls';
import { buildChuteDemoReplay } from '@/lib/scene/chuteDemo';
import { buildGearDemoReplay } from '@/lib/scene/gearDemo';
import { DEFAULT_SITE_ID, getLandingSite, parseSiteIdParam } from '@/lib/sites';
import {
  WEATHER_PRESETS,
  type AppScreen,
  type BestScoreRecord,
  type ControlInput,
  type LandingScore,
  type ReplayFrame,
  type ShuttleState,
  type SiteId,
  type StartPointId,
  type TimeOfDayId,
  type WeatherConfig,
} from '@/lib/types';

export default function ShuttleSimApp() {
  const [screen, setScreen] = useState<AppScreen>('title');
  const [siteId, setSiteId] = useState<SiteId>(DEFAULT_SITE_ID);
  const [startPoint, setStartPoint] = useState<StartPointId>('final');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDayId>('day');
  const [weather, setWeather] = useState<WeatherConfig>({ ...WEATHER_PRESETS.fair.config });
  const [showHacGuide, setShowHacGuide] = useState(true);
  const [touchSensitivity, setTouchSensitivity] = useState(DEFAULT_SENSITIVITY_PCT);
  const [flightRunId, setFlightRunId] = useState(1);
  const [flightCameraMode, setFlightCameraMode] = useState<'cockpit' | 'chase'>('cockpit');
  const [muted, setMuted] = useState(false);

  // Discrete UI state updated at low rate (never 60Hz)
  const [gearDownUi, setGearDownUi] = useState(false);
  const [gearStageUi, setGearStageUi] = useState<'up' | 'transit' | 'down'>('up');
  const [chuteUi, setChuteUi] = useState(false);
  const [speedbrakeUi, setSpeedbrakeUi] = useState(0.3);
  const [brakesUi, setBrakesUi] = useState(false);
  const [onGroundUi, setOnGroundUi] = useState(false);
  const [noseGearOnGroundUi, setNoseGearOnGroundUi] = useState(false);

  const [lastScore, setLastScore] = useState<LandingScore | null>(null);
  const [bestScore, setBestScore] = useState<BestScoreRecord>({
    bestTotal: 0,
    bestGrade: '—',
    totalLandings: 0,
    safeLandings: 0,
  });

  // Replay UI state
  const [replayPlaying, setReplayPlaying] = useState(true);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const [replayTime, setReplayTime] = useState(0);
  const [replayMaxTime, setReplayMaxTime] = useState(0);
  const [replayTouchdownTime, setReplayTouchdownTime] = useState<number | null>(null);
  const [replayCameraMode, setReplayCameraMode] = useState<ReplayCameraMode>('chase');
  const [replayActiveFrame, setReplayActiveFrame] = useState<ReplayFrame | null>(null);
  const [replayMeta, setReplayMeta] = useState<ReplayOverlayMeta | null>(null);
  const [replayOrigin, setReplayOrigin] = useState<'results' | 'leaderboard'>('results');

  // Leaderboard UI state
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [leaderboardSiteId, setLeaderboardSiteId] = useState<SiteId>(DEFAULT_SITE_ID);
  const [leaderboardHighlightId, setLeaderboardHighlightId] = useState<number | null>(null);
  const [leaderboardReturnScreen, setLeaderboardReturnScreen] = useState<'title' | 'results'>('title');
  const [savedConfirmation, setSavedConfirmation] = useState<SavedLeaderboardConfirmation | null>(null);

  const hudRef = useRef<ShuttleHudHandle | null>(null);
  const audioRef = useRef<ShuttleAudioEngine | null>(null);
  const replayFramesRef = useRef<ReplayFrame[]>([]);
  const replayCursorRef = useRef<{
    playing: boolean;
    speed: number;
    time: number;
    cameraMode: ReplayCameraMode;
  }>({
    playing: true,
    speed: 1,
    time: 0,
    cameraMode: 'chase',
  });

  const inputRef = useRef<ControlInput>({
    pitch: 0,
    roll: 0,
    yaw: 0,
    speedbrake: 0.3,
    gearDown: false,
    chuteDeployed: false,
    brakes: 0,
  });

  const [hasReplay, setHasReplay] = useState(false);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const keyboardYawRef = useRef<number>(0);
  const touchYawRef = useRef<number>(0);
  const screenRef = useRef<AppScreen>(screen);
  const leaderboardOpenRef = useRef<boolean>(false);
  const savedUserConfigRef = useRef<{
    siteId: SiteId;
    startPoint: StartPointId;
    timeOfDay: TimeOfDayId;
    weather: WeatherConfig;
  } | null>(null);
  const lastGroundSyncRef = useRef(false);
  const lastNoseGroundSyncRef = useRef(false);
  const lastGearStageSyncRef = useRef<'up' | 'transit' | 'down'>('up');

  useEffect(() => {
    leaderboardOpenRef.current = leaderboardOpen;
  }, [leaderboardOpen]);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  // Sync document.body.dataset.state for accessibility / state verification
  useEffect(() => {
    const stateAttr =
      screen === 'results'
        ? 'gameover'
        : screen === 'replay'
          ? 'replay'
          : screen;
    document.body.dataset.state = stateAttr;
  }, [screen]);

  useEffect(() => {
    document.body.dataset.timeOfDay = timeOfDay;
  }, [timeOfDay]);

  useEffect(() => {
    document.body.dataset.siteId = siteId;
  }, [siteId]);

  // Load persisted personal best on mount + handle ?site= / ?autostart=1
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setBestScore(loadBestScore());
      setTouchSensitivity(loadTouchSensitivity());
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const siteParam = parseSiteIdParam(params.get('site'));
        if (siteParam) {
          setSiteId(siteParam);
        }
        const timeParam = params.get('time');
        if (timeParam === 'day' || timeParam === 'dusk' || timeParam === 'night' || timeParam === 'dawn') {
          setTimeOfDay(timeParam);
        }
        const wParam = params.get('weather');
        const rainParam = params.get('rain');
        const surfParam = params.get('surface');
        if (wParam || rainParam !== null || surfParam) {
          let nextWeather =
            wParam === 'fair' || wParam === 'crosswind' || wParam === 'lowCeiling' || wParam === 'storm'
              ? { ...WEATHER_PRESETS[wParam].config }
              : { ...WEATHER_PRESETS.fair.config };
          if (rainParam !== null && Number.isFinite(Number(rainParam))) {
            nextWeather = {
              ...nextWeather,
              preset: 'custom',
              precipitation: Math.max(0, Math.min(100, Number(rainParam))),
            };
          }
          if (surfParam === 'dry' || surfParam === 'damp' || surfParam === 'wet' || surfParam === 'standing') {
            nextWeather = {
              ...nextWeather,
              preset: 'custom',
              runwayCondition: surfParam,
            };
          }
          setWeather(nextWeather);
        } else if (siteParam) {
          setWeather({
            ...WEATHER_PRESETS.fair.config,
            windDirectionDeg: getLandingSite(siteParam).defaultWindDirDeg,
          });
        }
        const hasWeatherOverride = Boolean(wParam || rainParam !== null || surfParam);
        if (params.get('demo') === 'chute') {
          if (!hasWeatherOverride) {
            setWeather({ ...WEATHER_PRESETS.crosswind.config });
          }
          const demo = buildChuteDemoReplay();
          const maxT = demo.frames.length > 0 ? demo.frames[demo.frames.length - 1].t : 0;
          const camRaw = params.get('cam');
          const camMode: ReplayCameraMode =
            camRaw === 'side' || camRaw === 'tower' || camRaw === 'orbit' || camRaw === 'cockpit'
              ? camRaw
              : 'chase';
          const tRaw = params.get('t');
          const parsedT = tRaw !== null ? Number(tRaw) : NaN;
          const initialT = Number.isFinite(parsedT)
            ? Math.max(0, Math.min(maxT, parsedT))
            : Math.min(maxT, 0.6);
          const paused = params.get('paused') === '1';
          replayFramesRef.current = demo.frames;
          replayCursorRef.current = {
            playing: !paused,
            speed: 1,
            time: initialT,
            cameraMode: camMode,
          };
          setHasReplay(demo.frames.length > 2);
          setReplayMaxTime(maxT);
          setReplayTouchdownTime(demo.touchdownTime);
          setReplayTime(initialT);
          setReplaySpeed(1);
          setReplayCameraMode(camMode);
          setReplayPlaying(!paused);
          setReplayActiveFrame(demo.frames[0] ?? null);
          setScreen('replay');
        } else if (params.get('demo') === 'gear') {
          if (!hasWeatherOverride) {
            setWeather({ ...WEATHER_PRESETS.fair.config });
          }
          const demo = buildGearDemoReplay();
          const maxT = demo.frames.length > 0 ? demo.frames[demo.frames.length - 1].t : 0;
          const camRaw = params.get('cam');
          const camMode: ReplayCameraMode =
            camRaw === 'chase' || camRaw === 'tower' || camRaw === 'orbit' || camRaw === 'cockpit'
              ? camRaw
              : 'side';
          const tRaw = params.get('t');
          const parsedT = tRaw !== null ? Number(tRaw) : NaN;
          const initialT = Number.isFinite(parsedT)
            ? Math.max(0, Math.min(maxT, parsedT))
            : Math.min(maxT, 0.35);
          const paused = params.get('paused') === '1';
          replayFramesRef.current = demo.frames;
          replayCursorRef.current = {
            playing: !paused,
            speed: 1,
            time: initialT,
            cameraMode: camMode,
          };
          setHasReplay(demo.frames.length > 2);
          setReplayMaxTime(maxT);
          setReplayTouchdownTime(null);
          setReplayTime(initialT);
          setReplaySpeed(1);
          setReplayCameraMode(camMode);
          setReplayPlaying(!paused);
          setReplayActiveFrame(demo.frames[0] ?? null);
          setScreen('replay');
        } else if (params.get('autostart') === '1') {
          const sp = params.get('start') === 'hac' ? 'hac' : 'final';
          setStartPoint(sp);
          inputRef.current = {
            pitch: 0,
            roll: 0,
            yaw: 0,
            speedbrake: sp === 'hac' ? 0.2 : 0.3,
            gearDown: false,
            chuteDeployed: false,
            brakes: 0,
          };
          setSpeedbrakeUi(sp === 'hac' ? 0.2 : 0.3);
          setGearDownUi(false);
          setGearStageUi('up');
          setChuteUi(false);
          setBrakesUi(false);
          setOnGroundUi(false);
          setNoseGearOnGroundUi(false);
          setFlightCameraMode('cockpit');
          keyboardYawRef.current = 0;
          touchYawRef.current = 0;
          lastGroundSyncRef.current = false;
          lastNoseGroundSyncRef.current = false;
          lastGearStageSyncRef.current = 'up';
          setFlightRunId((id) => id + 1);
          setScreen('playing');
        } else if (params.get('leaderboard') === '1') {
          setLeaderboardSiteId(siteParam ?? DEFAULT_SITE_ID);
          setLeaderboardReturnScreen('title');
          setLeaderboardOpen(true);
        }
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const resetInputsForStart = useCallback((sp: StartPointId) => {
    keysPressedRef.current.clear();
    const initialSb = sp === 'hac' ? 0.2 : 0.3;
    inputRef.current = {
      pitch: 0,
      roll: 0,
      yaw: 0,
      speedbrake: initialSb,
      gearDown: false,
      chuteDeployed: false,
      brakes: 0,
    };
    setSpeedbrakeUi(initialSb);
    setGearDownUi(false);
    setGearStageUi('up');
    setChuteUi(false);
    setBrakesUi(false);
    setOnGroundUi(false);
    setNoseGearOnGroundUi(false);
    setFlightCameraMode('cockpit');
    keyboardYawRef.current = 0;
    touchYawRef.current = 0;
    lastGroundSyncRef.current = false;
    lastNoseGroundSyncRef.current = false;
    lastGearStageSyncRef.current = 'up';
  }, []);

  const handleSiteChange = useCallback((nextSite: SiteId) => {
    setSiteId(nextSite);
    setWeather((prev) =>
      prev.preset === 'fair'
        ? { ...prev, windDirectionDeg: getLandingSite(nextSite).defaultWindDirDeg }
        : prev
    );
  }, []);

  const restoreUserConfigIfSaved = useCallback(() => {
    const saved = savedUserConfigRef.current;
    if (!saved) return;
    setSiteId(saved.siteId);
    setStartPoint(saved.startPoint);
    setTimeOfDay(saved.timeOfDay);
    setWeather(saved.weather);
    savedUserConfigRef.current = null;
  }, []);

  const startApproach = useCallback(() => {
    audioRef.current?.unlock();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    restoreUserConfigIfSaved();
    resetInputsForStart(startPoint);
    setLastScore(null);
    setSavedConfirmation(null);
    setReplayMeta(null);
    setReplayOrigin('results');
    setLeaderboardOpen(false);
    setFlightRunId((id) => id + 1);
    setScreen('playing');
  }, [resetInputsForStart, restoreUserConfigIfSaved, startPoint]);

  const handleRestart = useCallback(() => {
    audioRef.current?.unlock();
    restoreUserConfigIfSaved();
    resetInputsForStart(startPoint);
    setLastScore(null);
    setSavedConfirmation(null);
    setReplayMeta(null);
    setReplayOrigin('results');
    setLeaderboardOpen(false);
    setFlightRunId((id) => id + 1);
    setScreen('playing');
  }, [resetInputsForStart, restoreUserConfigIfSaved, startPoint]);

  const handleFlightComplete = useCallback((finalState: ShuttleState, frames: ReplayFrame[]) => {
    const score = evaluateLandingScore(finalState);
    const updatedBest = saveBestScore(score);
    setLastScore(score);
    setSavedConfirmation(null);
    setBestScore(updatedBest);
    replayFramesRef.current = frames;
    setHasReplay(frames.length > 2);
    const maxT = frames.length > 0 ? frames[frames.length - 1].t : 0;
    setReplayMaxTime(maxT);
    setReplayTouchdownTime(finalState.touchdown ? finalState.touchdown.time : null);
    setReplayMeta(null);
    setReplayOrigin('results');
    setScreen('results');
  }, []);

  const openReplay = useCallback(() => {
    const frames = replayFramesRef.current;
    const maxT = frames.length > 0 ? frames[frames.length - 1].t : 0;
    // Start replay right around final flare/approach or beginning
    const startT = Math.max(0, replayTouchdownTime !== null ? replayTouchdownTime - 14 : 0);
    replayCursorRef.current = {
      playing: true,
      speed: 1,
      time: startT,
      cameraMode: 'chase',
    };
    setReplayMaxTime(maxT);
    setReplayTime(startT);
    setReplayPlaying(true);
    setReplaySpeed(1);
    setReplayCameraMode('chase');
    setReplayMeta(null);
    setReplayOrigin('results');
    setScreen('replay');
  }, [replayTouchdownTime]);

  const handleOpenLeaderboard = useCallback(
    (targetSiteId?: SiteId, highlightId?: number | null, returnTo: 'title' | 'results' = 'title') => {
      setLeaderboardSiteId(targetSiteId ?? siteId);
      setLeaderboardHighlightId(highlightId ?? null);
      setLeaderboardReturnScreen(returnTo);
      setLeaderboardOpen(true);
    },
    [siteId]
  );

  const handleSaveToLeaderboard = useCallback(
    async (pilotName: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!lastScore) {
        return { ok: false, error: 'No landing score available to save.' };
      }
      const targetSiteId = lastScore.siteId ?? siteId;
      try {
        const res = await fetch('/api/leaderboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pilotName,
            siteId: targetSiteId,
            startPoint,
            timeOfDay,
            weather,
            score: lastScore,
            touchdownTime: replayTouchdownTime,
            replayFrames: replayFramesRef.current,
          }),
        });
        const data = (await res.json()) as {
          entry?: { id: number; pilotName: string; siteId: SiteId };
          rank?: number;
          error?: string;
        };
        if (!res.ok || !data.entry) {
          return { ok: false, error: data.error || 'Unable to save to leaderboard.' };
        }
        setSavedConfirmation({
          entryId: data.entry.id,
          pilotName: data.entry.pilotName,
          rank: data.rank ?? 1,
          siteShortCode: getLandingSite(data.entry.siteId).shortCode,
        });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while saving to local database.' };
      }
    },
    [lastScore, replayTouchdownTime, siteId, startPoint, timeOfDay, weather]
  );

  const handleWatchLeaderboardReplay = useCallback(
    (entry: LeaderboardEntryWithReplay) => {
      // Save user's current setup once so exiting the replay restores it cleanly
      if (!savedUserConfigRef.current) {
        savedUserConfigRef.current = {
          siteId,
          startPoint,
          timeOfDay,
          weather: { ...weather },
        };
      }
      const maxT =
        entry.replayFrames.length > 0
          ? entry.replayFrames[entry.replayFrames.length - 1].t
          : 0;
      const startT = Math.max(
        0,
        entry.touchdownTime !== null ? Math.min(maxT, entry.touchdownTime - 10) : 0
      );
      replayFramesRef.current = entry.replayFrames;
      replayCursorRef.current = {
        playing: true,
        speed: 1,
        time: startT,
        cameraMode: 'chase',
      };
      setSiteId(entry.siteId);
      setTimeOfDay(entry.timeOfDay);
      setWeather({ ...entry.weather });
      setHasReplay(entry.replayFrames.length > 2);
      setReplayMaxTime(maxT);
      setReplayTouchdownTime(entry.touchdownTime);
      setReplayTime(startT);
      setReplayPlaying(true);
      setReplaySpeed(1);
      setReplayCameraMode('chase');
      setReplayActiveFrame(entry.replayFrames[0] ?? null);
      setReplayMeta({
        pilotName: entry.pilotName,
        totalScore: entry.totalScore,
        grade: entry.grade,
        siteShortCode: getLandingSite(entry.siteId).shortCode,
      });
      setReplayOrigin('leaderboard');
      setLeaderboardSiteId(entry.siteId);
      setLeaderboardHighlightId(entry.id);
      setLeaderboardOpen(false);
      setScreen('replay');
    },
    [siteId, startPoint, timeOfDay, weather]
  );

  const handleBackFromReplay = useCallback(() => {
    if (replayOrigin === 'leaderboard') {
      const originSite = leaderboardSiteId;
      restoreUserConfigIfSaved();
      setReplayMeta(null);
      setLeaderboardSiteId(originSite);
      setScreen(leaderboardReturnScreen);
      setLeaderboardOpen(true);
      return;
    }
    setScreen('results');
  }, [leaderboardReturnScreen, leaderboardSiteId, replayOrigin, restoreUserConfigIfSaved]);

  // Keyboard flight controls
  useEffect(() => {
    const syncAxesFromKeys = () => {
      const k = keysPressedRef.current;
      const pitchUp = k.has('KeyS') || k.has('ArrowDown');
      const pitchDn = k.has('KeyW') || k.has('ArrowUp');
      const rollL = k.has('KeyA') || k.has('ArrowLeft');
      const rollR = k.has('KeyD') || k.has('ArrowRight');
      const yawL = k.has('KeyQ');
      const yawR = k.has('KeyE');
      const brake = k.has('KeyB') || k.has('Space');

      if (pitchUp || pitchDn) {
        inputRef.current.pitch = (pitchUp ? 1 : 0) - (pitchDn ? 1 : 0);
      } else {
        inputRef.current.pitch = 0;
      }
      if (rollL || rollR) {
        inputRef.current.roll = (rollR ? 1 : 0) - (rollL ? 1 : 0);
      } else {
        inputRef.current.roll = 0;
      }
      keyboardYawRef.current = (yawR ? 1 : 0) - (yawL ? 1 : 0);
      inputRef.current.yaw = combineYawInputs(keyboardYawRef.current, touchYawRef.current);
      inputRef.current.brakes = brake ? 1 : 0;
      setBrakesUi(brake);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
        return;
      }

      // Title screen quick start on Enter / Space (skip when modal open or non-start button focused)
      if (
        screenRef.current === 'title' &&
        !leaderboardOpenRef.current &&
        (e.code === 'Enter' || e.code === 'Space')
      ) {
        if (e.target instanceof HTMLButtonElement && e.target.dataset.start !== 'true') {
          return;
        }
        e.preventDefault();
        startApproach();
        return;
      }

      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (screenRef.current === 'playing') {
          e.preventDefault();
          setScreen('paused');
        } else if (screenRef.current === 'paused') {
          e.preventDefault();
          setScreen('playing');
        }
        return;
      }

      if (e.code === 'KeyM') {
        setMuted((m) => !m);
        return;
      }

      if (screenRef.current !== 'playing') return;

      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }

      if (e.code === 'KeyR' && !e.repeat) {
        handleRestart();
        return;
      }

      if (e.code === 'KeyG' && !e.repeat) {
        inputRef.current.gearDown = true;
        setGearDownUi(true);
        return;
      }

      if (e.code === 'KeyC' && !e.repeat) {
        inputRef.current.chuteDeployed = true;
        setChuteUi(true);
        return;
      }

      if (e.code === 'KeyV' && !e.repeat) {
        setFlightCameraMode((m) => (m === 'cockpit' ? 'chase' : 'cockpit'));
        return;
      }

      if (e.code === 'KeyZ' || e.code === 'BracketLeft') {
        const next = Math.max(0, inputRef.current.speedbrake - 0.15);
        inputRef.current.speedbrake = next;
        setSpeedbrakeUi(next);
        return;
      }

      if (e.code === 'KeyX' || e.code === 'BracketRight') {
        const next = Math.min(1, inputRef.current.speedbrake + 0.15);
        inputRef.current.speedbrake = next;
        setSpeedbrakeUi(next);
        return;
      }

      keysPressedRef.current.add(e.code);
      syncAxesFromKeys();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!keysPressedRef.current.has(e.code)) return;
      keysPressedRef.current.delete(e.code);
      syncAxesFromKeys();
    };

    const clearKeys = () => {
      keysPressedRef.current.clear();
      keyboardYawRef.current = 0;
      inputRef.current.pitch = 0;
      inputRef.current.roll = 0;
      inputRef.current.yaw = combineYawInputs(0, touchYawRef.current);
      inputRef.current.brakes = 0;
      setBrakesUi(false);
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [handleRestart, startApproach]);

  // Zero-GC HUD update bridge
  const handleHudTick = useCallback((snap: HudLiveSnapshot) => {
    hudRef.current?.update(snap);
    if (snap.screen === 'playing') {
      if (snap.mainGearOnGround !== lastGroundSyncRef.current) {
        lastGroundSyncRef.current = snap.mainGearOnGround;
        setOnGroundUi(snap.mainGearOnGround);
      }
      if (snap.noseGearOnGround !== lastNoseGroundSyncRef.current) {
        lastNoseGroundSyncRef.current = snap.noseGearOnGround;
        setNoseGearOnGroundUi(snap.noseGearOnGround);
      }
      const nextGearStage: 'up' | 'transit' | 'down' =
        snap.gearExtension >= 0.995 ? 'down' : snap.gearExtension > 0.005 ? 'transit' : 'up';
      if (nextGearStage !== lastGearStageSyncRef.current) {
        lastGearStageSyncRef.current = nextGearStage;
        setGearStageUi(nextGearStage);
      }
    }
  }, []);

  const handleReplayTimeTick = useCallback((t: number, frame: ReplayFrame | null) => {
    setReplayTime(t);
    setReplayActiveFrame(frame);
    setReplayPlaying(replayCursorRef.current.playing);
  }, []);

  const showHud =
    screen === 'playing' ||
    screen === 'paused' ||
    (screen === 'replay' && replayCameraMode === 'cockpit');

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#070b11]">
      {/* Isolated Full-Viewport WebGL 3D Canvas */}
      <ShuttleCanvas
        screen={screen}
        siteId={siteId}
        startPoint={startPoint}
        timeOfDay={timeOfDay}
        weather={weather}
        showHacGuide={showHacGuide}
        flightRunId={flightRunId}
        flightCameraMode={flightCameraMode}
        muted={muted}
        inputRef={inputRef}
        replayFramesRef={replayFramesRef}
        replayCursorRef={replayCursorRef}
        onHudTick={handleHudTick}
        onFlightComplete={handleFlightComplete}
        onReplayTimeTick={handleReplayTimeTick}
        onAudioRef={(eng) => {
          audioRef.current = eng;
        }}
      />

      {/* Collimated Space Shuttle Heads-Up Display */}
      <ShuttleHud
        ref={hudRef}
        visible={showHud}
        showWindscreen={screen !== 'playing' || flightCameraMode === 'cockpit'}
        siteId={siteId}
      />

      {/* Title Screen Mission Configuration */}
      {screen === 'title' && (
        <TitleOverlay
          siteId={siteId}
          startPoint={startPoint}
          timeOfDay={timeOfDay}
          weather={weather}
          showHacGuide={showHacGuide}
          touchSensitivity={touchSensitivity}
          bestScore={bestScore}
          onSiteChange={handleSiteChange}
          onStartPointChange={setStartPoint}
          onTimeOfDayChange={setTimeOfDay}
          onWeatherChange={setWeather}
          onShowHacGuideChange={setShowHacGuide}
          onTouchSensitivityChange={(pct) => setTouchSensitivity(saveTouchSensitivity(pct))}
          onStart={startApproach}
          onOpenLeaderboard={() => handleOpenLeaderboard(siteId, null, 'title')}
        />
      )}

      {/* Active Flight Touch & Mobile Controls */}
      {screen === 'playing' && (
        <TouchControls
          inputRef={inputRef}
          keyboardYawRef={keyboardYawRef}
          touchYawRef={touchYawRef}
          flightRunId={flightRunId}
          gearDown={gearDownUi}
          gearStage={gearStageUi}
          chuteDeployed={chuteUi}
          speedbrakeUi={speedbrakeUi}
          brakesActive={brakesUi}
          muted={muted}
          mainGearOnGround={onGroundUi}
          noseGearOnGround={noseGearOnGroundUi}
          touchSensitivity={touchSensitivity}
          cameraMode={flightCameraMode}
          onToggleCamera={() => setFlightCameraMode((m) => (m === 'cockpit' ? 'chase' : 'cockpit'))}
          onSpeedbrakeChange={(val) => {
            inputRef.current.speedbrake = val;
            setSpeedbrakeUi(val);
          }}
          onGearToggle={() => {
            inputRef.current.gearDown = true;
            setGearDownUi(true);
          }}
          onChuteDeploy={() => {
            inputRef.current.chuteDeployed = true;
            setChuteUi(true);
          }}
          onBrakeChange={(active) => {
            inputRef.current.brakes = active ? 1 : 0;
            setBrakesUi(active);
          }}
          onPause={() => setScreen('paused')}
          onRestart={handleRestart}
          onToggleMute={() => setMuted((m) => !m)}
        />
      )}

      {/* Pause Modal */}
      {screen === 'paused' && (
        <PauseModal
          siteLabel={getLandingSite(siteId).fullLabel}
          timeOfDay={timeOfDay}
          runwayCondition={weather.runwayCondition ?? 'dry'}
          touchSensitivity={touchSensitivity}
          onTimeOfDayChange={setTimeOfDay}
          onRunwayConditionChange={(cond) =>
            setWeather((prev) => ({ ...prev, preset: 'custom', runwayCondition: cond }))
          }
          onTouchSensitivityChange={(pct) => setTouchSensitivity(saveTouchSensitivity(pct))}
          onResume={() => setScreen('playing')}
          onRestart={handleRestart}
          onTitle={() => setScreen('title')}
        />
      )}

      {/* Post-Landing Debrief & Scoring Modal */}
      {screen === 'results' && lastScore && (
        <ResultsModal
          score={lastScore}
          bestScore={bestScore}
          hasReplay={hasReplay}
          savedConfirmation={savedConfirmation}
          onSaveToLeaderboard={handleSaveToLeaderboard}
          onOpenLeaderboard={(highlightId) =>
            handleOpenLeaderboard(lastScore.siteId ?? siteId, highlightId, 'results')
          }
          onReplay={openReplay}
          onFlyAgain={handleRestart}
          onConfigure={() => setScreen('title')}
        />
      )}

      {/* 3D Replay Mode Controls */}
      {screen === 'replay' && (
        <ReplayOverlay
          playing={replayPlaying}
          currentTime={replayTime}
          maxTime={replayMaxTime}
          touchdownTime={replayTouchdownTime}
          speed={replaySpeed}
          cameraMode={replayCameraMode}
          timeOfDay={timeOfDay}
          activeFrame={replayActiveFrame}
          replayMeta={replayMeta}
          backLabel={replayOrigin === 'leaderboard' ? 'Leaderboard' : 'Scores'}
          onTimeOfDayChange={setTimeOfDay}
          onTogglePlay={() => {
            const cur = replayCursorRef.current;
            if (!cur.playing && cur.time >= replayMaxTime - 0.1) {
              cur.time = 0;
            }
            cur.playing = !cur.playing;
            setReplayPlaying(cur.playing);
          }}
          onScrub={(t) => {
            replayCursorRef.current.time = t;
            setReplayTime(t);
          }}
          onJumpTouchdown={() => {
            if (replayTouchdownTime === null) return;
            const target = Math.max(0, replayTouchdownTime - 3.5);
            replayCursorRef.current.time = target;
            replayCursorRef.current.playing = true;
            setReplayTime(target);
            setReplayPlaying(true);
          }}
          onRestartReplay={() => {
            replayCursorRef.current.time = 0;
            replayCursorRef.current.playing = true;
            setReplayTime(0);
            setReplayPlaying(true);
          }}
          onSpeedChange={(sp) => {
            replayCursorRef.current.speed = sp;
            setReplaySpeed(sp);
          }}
          onCameraModeChange={(mode) => {
            replayCursorRef.current.cameraMode = mode;
            setReplayCameraMode(mode);
          }}
          onBackToResults={handleBackFromReplay}
          onFlyAgain={handleRestart}
        />
      )}

      {/* Per-Site Local Database Leaderboard Modal */}
      {leaderboardOpen && (
        <LeaderboardModal
          initialSiteId={leaderboardSiteId}
          highlightEntryId={leaderboardHighlightId}
          onClose={() => setLeaderboardOpen(false)}
          onWatchReplay={handleWatchLeaderboardReplay}
        />
      )}
    </main>
  );
}
