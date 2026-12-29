'use client';

import React, { useEffect, useRef } from 'react';
import {
  ArrowDownCircle,
  Camera,
  ChevronLeft,
  ChevronRight,
  Pause,
  RotateCcw,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ControlInput } from '@/lib/types';
import { applyTouchStickCurve } from '@/lib/controlSensitivity';
import {
  combineYawInputs,
  computeRudderAxis,
  computeSteeringMode,
  computeStickVector,
  formatYawReadout,
  isPrimaryPointerDown,
  shouldAcceptPointer,
  shouldFireClick,
  shouldReleasePointer,
} from '@/lib/touchControls';

interface TouchControlsProps {
  inputRef: React.MutableRefObject<ControlInput>;
  keyboardYawRef: React.MutableRefObject<number>;
  touchYawRef: React.MutableRefObject<number>;
  flightRunId: number;
  gearDown: boolean;
  gearStage?: 'up' | 'transit' | 'down';
  chuteDeployed: boolean;
  speedbrakeUi: number;
  brakesActive: boolean;
  muted: boolean;
  mainGearOnGround: boolean;
  noseGearOnGround: boolean;
  touchSensitivity: number;
  cameraMode?: 'cockpit' | 'chase';
  onToggleCamera?: () => void;
  onSpeedbrakeChange: (val: number) => void;
  onGearToggle: () => void;
  onChuteDeploy: () => void;
  onBrakeChange: (active: boolean) => void;
  onPause: () => void;
  onRestart: () => void;
  onToggleMute: () => void;
}

/**
 * Mobile & Touch-first flight controls engineered for reliable simultaneous multi-touch
 * and zero center-viewport occlusion.
 * Bottom-left: spring-return Rudder / Nose Wheel Steering (NWS) bar + Speedbrake slider + Gear / Chute / Wheel Brakes.
 * Bottom-right: virtual spring-return Control Stick Steering (CSS) pad for Pitch & Roll
 *   (automatically doubles as horizontal Nose Wheel Steering once nose gear is on the ground).
 * Top-right: unobtrusive utility icons (Mute, Restart, Pause).
 */
export default function TouchControls({
  inputRef,
  keyboardYawRef,
  touchYawRef,
  flightRunId,
  gearDown,
  gearStage,
  chuteDeployed,
  speedbrakeUi,
  brakesActive,
  muted,
  mainGearOnGround,
  noseGearOnGround,
  touchSensitivity,
  cameraMode = 'cockpit',
  onToggleCamera,
  onSpeedbrakeChange,
  onGearToggle,
  onChuteDeploy,
  onBrakeChange,
  onPause,
  onRestart,
  onToggleMute,
}: TouchControlsProps) {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const rudderTrackRef = useRef<HTMLDivElement | null>(null);
  const rudderKnobRef = useRef<HTMLDivElement | null>(null);
  const rudderFillRef = useRef<HTMLDivElement | null>(null);
  const rudderReadoutRef = useRef<HTMLSpanElement | null>(null);

  const activeStickPointerId = useRef<number | null>(null);
  const activeRudderPointerId = useRef<number | null>(null);
  const activeBrakePointerId = useRef<number | null>(null);
  const rudderBarYawRef = useRef<number>(0);
  const stickNwsYawRef = useRef<number>(0);
  const lastPointerActivateRef = useRef<Record<string, number>>({});

  const steeringMode = computeSteeringMode(mainGearOnGround, noseGearOnGround);
  const steeringLabel =
    steeringMode === 'nws'
      ? 'NWS Steering'
      : steeringMode === 'derotate'
        ? 'Rudder / NWS'
        : 'Rudder';

  const setKnobTransform = (x: number, y: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  };

  const syncCombinedYaw = () => {
    const touchYaw = combineYawInputs(rudderBarYawRef.current, stickNwsYawRef.current);
    touchYawRef.current = touchYaw;
    inputRef.current.yaw = combineYawInputs(keyboardYawRef.current, touchYaw);
  };

  const getTrackHalfTravelPx = () => {
    const rect = rudderTrackRef.current?.getBoundingClientRect();
    return rect ? Math.max(0, rect.width / 2 - 26) : 0;
  };

  const renderRudderVisuals = (rawNorm: number, curvedYaw: number, halfTravelPx: number) => {
    const clampedRaw = Math.max(-1, Math.min(1, rawNorm));
    if (rudderKnobRef.current) {
      rudderKnobRef.current.style.transform = `translate3d(${clampedRaw * halfTravelPx}px, 0, 0)`;
    }
    if (rudderFillRef.current) {
      const trackWidth = rudderTrackRef.current?.getBoundingClientRect().width ?? 0;
      const pct = trackWidth > 0 ? (Math.abs(clampedRaw) * halfTravelPx / trackWidth) * 100 : 0;
      if (clampedRaw >= 0) {
        rudderFillRef.current.style.left = '50%';
        rudderFillRef.current.style.width = `${pct.toFixed(1)}%`;
      } else {
        rudderFillRef.current.style.left = `${(50 - pct).toFixed(1)}%`;
        rudderFillRef.current.style.width = `${pct.toFixed(1)}%`;
      }
    }
    const readout = formatYawReadout(curvedYaw);
    if (rudderReadoutRef.current) {
      rudderReadoutRef.current.textContent = readout;
    }
    if (rudderTrackRef.current) {
      const valuePct = Math.round(curvedYaw * 100);
      rudderTrackRef.current.setAttribute('aria-valuenow', String(valuePct));
      rudderTrackRef.current.setAttribute(
        'aria-valuetext',
        readout === 'CTR' ? 'Centered' : readout.startsWith('L') ? `Left ${Math.abs(valuePct)}%` : `Right ${valuePct}%`
      );
      rudderTrackRef.current.dataset.yawCmd = curvedYaw.toFixed(2);
    }
  };

  const updateRudder = (clientX: number) => {
    const el = rudderTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const halfTrack = rect.width * 0.4;
    const halfTravelPx = getTrackHalfTravelPx();
    const rawNorm = computeRudderAxis(clientX - cx, halfTrack);
    const curvedYaw = applyTouchStickCurve(rawNorm, touchSensitivity);
    rudderBarYawRef.current = curvedYaw;
    renderRudderVisuals(rawNorm, curvedYaw, halfTravelPx);
    syncCombinedYaw();
  };

  const resetRudder = () => {
    activeRudderPointerId.current = null;
    rudderBarYawRef.current = 0;
    syncCombinedYaw();
    if (stickNwsYawRef.current !== 0) {
      renderRudderVisuals(stickNwsYawRef.current, stickNwsYawRef.current, getTrackHalfTravelPx());
    } else {
      renderRudderVisuals(0, 0, 0);
    }
  };

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    const vec = computeStickVector(clientX - cx, clientY - cy, maxR);
    const curvedX = applyTouchStickCurve(vec.normX, touchSensitivity);
    const curvedY = applyTouchStickCurve(vec.normY, touchSensitivity);

    if (noseGearOnGround) {
      // On rollout with nose gear planted, horizontal stick steers the nose wheel smoothly
      // so pilots can hold Brake with the left thumb and steer with the right thumb.
      setKnobTransform(vec.x, 0);
      inputRef.current.roll = 0;
      inputRef.current.pitch = 0;
      stickNwsYawRef.current = curvedX;
      syncCombinedYaw();
      // Mirror NWS deflection on the readout when the dedicated bar isn't actively dragged
      if (activeRudderPointerId.current === null) {
        renderRudderVisuals(vec.normX, curvedX, getTrackHalfTravelPx());
      }
    } else {
      // Roll right = +1, Pull back/down on stick = pitch UP (+1) with deadzone + exponential curve
      setKnobTransform(vec.x, vec.y);
      inputRef.current.roll = curvedX;
      inputRef.current.pitch = curvedY;
      if (stickNwsYawRef.current !== 0) {
        stickNwsYawRef.current = 0;
        syncCombinedYaw();
      }
    }
  };

  const resetStick = () => {
    activeStickPointerId.current = null;
    setKnobTransform(0, 0);
    inputRef.current.roll = 0;
    inputRef.current.pitch = 0;
    if (stickNwsYawRef.current !== 0) {
      stickNwsYawRef.current = 0;
      syncCombinedYaw();
      if (activeRudderPointerId.current === null) {
        renderRudderVisuals(0, 0, 0);
      }
    }
  };

  // Clear local touch steering state whenever a fresh flight run starts
  useEffect(() => {
    activeStickPointerId.current = null;
    activeRudderPointerId.current = null;
    activeBrakePointerId.current = null;
    rudderBarYawRef.current = 0;
    stickNwsYawRef.current = 0;
    touchYawRef.current = 0;
    setKnobTransform(0, 0);
    renderRudderVisuals(0, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flightRunId]);

  // Clear stick-linked NWS yaw if transitioning back off ground
  useEffect(() => {
    if (!noseGearOnGround && stickNwsYawRef.current !== 0) {
      stickNwsYawRef.current = 0;
      syncCombinedYaw();
      if (activeRudderPointerId.current === null) {
        renderRudderVisuals(0, 0, 0);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noseGearOnGround]);

  const trySetCapture = (el: HTMLElement, pointerId: number) => {
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Synthetic or cancelled pointers can throw; ignore safely.
    }
  };

  const handleInstantPointerDown = (
    id: string,
    action: () => void,
    disabled: boolean,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (disabled || !isPrimaryPointerDown(e.button, e.pointerType)) return;
    e.preventDefault();
    e.stopPropagation();
    lastPointerActivateRef.current[id] = performance.now();
    e.currentTarget.blur();
    action();
  };

  const handleInstantClick = (
    id: string,
    action: () => void,
    disabled: boolean,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (disabled) return;
    const lastMs = lastPointerActivateRef.current[id] ?? null;
    if (!shouldFireClick(e.detail, lastMs, performance.now())) return;
    e.currentTarget.blur();
    action();
  };

  const releaseBrake = (pointerId?: number) => {
    if (pointerId !== undefined && !shouldReleasePointer(activeBrakePointerId.current, pointerId)) {
      return;
    }
    if (activeBrakePointerId.current === null) return;
    activeBrakePointerId.current = null;
    onBrakeChange(false);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4 select-none">
      {/* Top-right compact square utility icons */}
      <div className="flex items-start justify-end gap-2">
        {onToggleCamera && (
          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => handleInstantPointerDown('camera', onToggleCamera, false, e)}
            onClick={(e) => handleInstantClick('camera', onToggleCamera, false, e)}
            aria-label={cameraMode === 'chase' ? 'Switch to cockpit camera' : 'Switch to chase camera'}
            aria-pressed={cameraMode === 'chase'}
            title="Toggle camera [V]"
            className={`pointer-events-auto touch-none select-none flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
              cameraMode === 'chase'
                ? 'border-[#3cff82]/65 bg-[#3cff82]/14 text-[#3cff82]'
                : 'border-white/15 bg-[#080e16]/85 text-[#e2e8f0] hover:border-[#3cff82]/60 hover:text-[#3cff82]'
            }`}
          >
            <Camera className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(e) => handleInstantPointerDown('mute', onToggleMute, false, e)}
          onClick={(e) => handleInstantClick('mute', onToggleMute, false, e)}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto touch-none select-none flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#080e16]/85 text-[#e2e8f0] hover:border-[#3cff82]/60 hover:text-[#3cff82] transition-colors"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(e) => handleInstantPointerDown('restart', onRestart, false, e)}
          onClick={(e) => handleInstantClick('restart', onRestart, false, e)}
          aria-label="Restart approach"
          className="pointer-events-auto touch-none select-none flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#080e16]/85 text-[#e2e8f0] hover:border-[#3cff82]/60 hover:text-[#3cff82] transition-colors"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(e) => handleInstantPointerDown('pause', onPause, false, e)}
          onClick={(e) => handleInstantClick('pause', onPause, false, e)}
          aria-label="Pause simulation"
          className="pointer-events-auto touch-none select-none flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 bg-[#080e16]/85 text-[#e2e8f0] hover:border-[#3cff82]/60 hover:text-[#3cff82] transition-colors"
        >
          <Pause className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom corners: Left = Rudder/NWS + Systems & Speedbrake | Right = Virtual Control Stick */}
      <div className="flex items-end justify-between gap-2.5 sm:gap-4 pb-1">
        {/* Bottom-left steering & flight systems pod */}
        <div className="pointer-events-auto touch-none select-none flex w-[228px] sm:w-[258px] min-w-0 flex-col gap-2 rounded-xl border border-white/12 bg-[#080e16]/86 p-2 sm:p-2.5">
          {/* Speedbrake slider */}
          <div className="flex flex-col gap-1">
            <label
              htmlFor="speedbrake-slider"
              className="font-mono text-[10px] sm:text-[11px] font-medium text-[#cbd5e1] tabular-nums whitespace-nowrap"
            >
              Speedbrake {Math.round(speedbrakeUi * 100)}%
            </label>
            <input
              id="speedbrake-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(speedbrakeUi * 100)}
              onChange={(e) => onSpeedbrakeChange(Number(e.target.value) / 100)}
              aria-label="Speedbrake percentage"
              className="sts-slider touch-none w-full"
            />
          </div>

          {/* Gear / Chute / Wheel Brakes row */}
          <div className="grid grid-cols-3 gap-1 sm:gap-1.5 pt-0.5">
            <button
              type="button"
              tabIndex={-1}
              disabled={gearDown || gearStage === 'transit' || gearStage === 'down'}
              onPointerDown={(e) =>
                handleInstantPointerDown(
                  'gear',
                  onGearToggle,
                  gearDown || gearStage === 'transit' || gearStage === 'down',
                  e
                )
              }
              onClick={(e) =>
                handleInstantClick(
                  'gear',
                  onGearToggle,
                  gearDown || gearStage === 'transit' || gearStage === 'down',
                  e
                )
              }
              aria-label={
                gearStage === 'transit'
                  ? 'Landing gear deploying'
                  : gearDown || gearStage === 'down'
                    ? 'Landing gear locked down'
                    : 'Deploy landing gear'
              }
              title={
                gearDown || gearStage === 'transit' || gearStage === 'down'
                  ? 'Gear locked down (cannot retract)'
                  : 'Deploy landing gear [G]'
              }
              className={`touch-none select-none flex h-9 sm:h-10 items-center justify-center gap-1 rounded-lg border px-1.5 sm:px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors ${
                gearStage === 'transit'
                  ? 'border-[#f5a623]/75 bg-[#f5a623]/18 text-[#fde68a]'
                  : gearDown || gearStage === 'down'
                    ? 'border-[#3cff82]/70 bg-[#3cff82]/18 text-[#3cff82]'
                    : 'border-white/20 bg-white/5 text-[#eef2f6] hover:border-[#3cff82]/50'
              }`}
            >
              <ArrowDownCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{gearStage === 'transit' ? 'TRN' : gearDown || gearStage === 'down' ? 'DN' : 'Gear'}</span>
              <span className="hidden sm:inline opacity-65">[G]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              disabled={chuteDeployed}
              onPointerDown={(e) => handleInstantPointerDown('chute', onChuteDeploy, chuteDeployed, e)}
              onClick={(e) => handleInstantClick('chute', onChuteDeploy, chuteDeployed, e)}
              aria-label="Deploy drag chute"
              className={`touch-none select-none flex h-9 sm:h-10 items-center justify-center gap-1 rounded-lg border px-1.5 sm:px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors ${
                chuteDeployed
                  ? 'border-[#f5a623]/70 bg-[#f5a623]/18 text-[#f5a623]'
                  : mainGearOnGround
                    ? 'border-[#f5a623] bg-[#f5a623]/15 text-[#fde68a]'
                    : 'border-white/20 bg-white/5 text-[#eef2f6] hover:border-[#f5a623]/60'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>Chute</span>
              <span className="hidden sm:inline opacity-65">[C]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                if (!isPrimaryPointerDown(e.button, e.pointerType)) return;
                if (!shouldAcceptPointer(activeBrakePointerId.current, e.pointerId)) return;
                e.preventDefault();
                e.stopPropagation();
                activeBrakePointerId.current = e.pointerId;
                trySetCapture(e.currentTarget, e.pointerId);
                onBrakeChange(true);
              }}
              onPointerUp={(e) => releaseBrake(e.pointerId)}
              onPointerCancel={(e) => releaseBrake(e.pointerId)}
              onLostPointerCapture={(e) => releaseBrake(e.pointerId)}
              aria-label="Hold wheel brakes"
              className={`touch-none select-none flex h-9 sm:h-10 items-center justify-center gap-1 rounded-lg border px-1.5 sm:px-2 text-[11px] sm:text-xs font-medium whitespace-nowrap transition-colors ${
                brakesActive
                  ? 'border-[#ef4444] bg-[#ef4444]/25 text-[#fecaca]'
                  : 'border-white/20 bg-white/5 text-[#eef2f6] hover:border-white/40'
              }`}
            >
              <span>Brake</span>
              <span className="hidden sm:inline opacity-65">[B]</span>
            </button>
          </div>

          {/* Spring-return Proportional Rudder / Nose Gear Steering (NWS) bar */}
          <div className="flex flex-col gap-1 border-t border-white/10 pt-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`font-mono text-[10px] sm:text-[11px] font-medium whitespace-nowrap transition-colors ${
                  steeringMode === 'nws'
                    ? 'text-[#3cff82]'
                    : steeringMode === 'derotate'
                      ? 'text-[#f5a623]'
                      : 'text-[#cbd5e1]'
                }`}
              >
                {steeringLabel}
              </span>
              <span
                ref={rudderReadoutRef}
                className="font-mono text-[10px] sm:text-[11px] font-medium text-[#e2e8f0] tabular-nums whitespace-nowrap"
              >
                CTR
              </span>
            </div>
            <div
              ref={rudderTrackRef}
              onPointerDown={(e) => {
                if (!isPrimaryPointerDown(e.button, e.pointerType)) return;
                if (!shouldAcceptPointer(activeRudderPointerId.current, e.pointerId)) return;
                e.preventDefault();
                e.stopPropagation();
                activeRudderPointerId.current = e.pointerId;
                trySetCapture(e.currentTarget, e.pointerId);
                updateRudder(e.clientX);
              }}
              onPointerMove={(e) => {
                if (activeRudderPointerId.current !== e.pointerId) return;
                updateRudder(e.clientX);
              }}
              onPointerUp={(e) => {
                if (!shouldReleasePointer(activeRudderPointerId.current, e.pointerId)) return;
                resetRudder();
              }}
              onPointerCancel={(e) => {
                if (!shouldReleasePointer(activeRudderPointerId.current, e.pointerId)) return;
                resetRudder();
              }}
              onLostPointerCapture={(e) => {
                if (!shouldReleasePointer(activeRudderPointerId.current, e.pointerId)) return;
                resetRudder();
              }}
              role="slider"
              tabIndex={-1}
              aria-label={steeringMode === 'nws' ? 'Nose wheel steering' : 'Rudder and nose wheel steering'}
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={0}
              aria-valuetext="Centered"
              data-steering-mode={steeringMode}
              data-yaw-cmd="0.00"
              className={`relative flex h-10 w-full cursor-ew-resize touch-none select-none items-center justify-center overflow-hidden rounded-lg border bg-[#0d1520]/90 transition-colors ${
                steeringMode === 'nws'
                  ? 'border-[#3cff82]/45'
                  : steeringMode === 'derotate'
                    ? 'border-[#f5a623]/40'
                    : 'border-white/18'
              }`}
            >
              {/* Active proportional fill bar anchored at center */}
              <div
                ref={rudderFillRef}
                style={{ left: '50%', width: '0%' }}
                className={`pointer-events-none absolute inset-y-0 ${
                  steeringMode === 'nws' ? 'bg-[#3cff82]/30' : 'bg-[#3cff82]/22'
                }`}
              />
              {/* Center & quarter ticks */}
              <div className="pointer-events-none absolute left-1/4 top-1/2 h-2.5 w-px -translate-y-1/2 bg-white/14" />
              <div className="pointer-events-none absolute left-1/2 top-1/2 h-5 w-px -translate-x-1/2 -translate-y-1/2 bg-white/30" />
              <div className="pointer-events-none absolute left-3/4 top-1/2 h-2.5 w-px -translate-y-1/2 bg-white/14" />
              {/* Left & Right directional chevrons */}
              <ChevronLeft className="pointer-events-none absolute left-1.5 h-3.5 w-3.5 text-white/45" />
              <ChevronRight className="pointer-events-none absolute right-1.5 h-3.5 w-3.5 text-white/45" />
              {/* Spring-return tactile rudder/NWS handle */}
              <div
                ref={rudderKnobRef}
                className="pointer-events-none relative z-10 flex h-7 w-5 items-center justify-center rounded-md border border-[#3cff82]/85 bg-[#0d1d16]/95 shadow-[0_0_8px_rgba(60,255,130,0.2)]"
              >
                <div className="h-3.5 w-0.5 rounded-full bg-[#3cff82]" />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom-right Virtual Touch Control Stick Steering (CSS) Pad — switches to NWS L/R on rollout */}
        <div
          ref={stickRef}
          onPointerDown={(e) => {
            if (!isPrimaryPointerDown(e.button, e.pointerType)) return;
            if (!shouldAcceptPointer(activeStickPointerId.current, e.pointerId)) return;
            e.preventDefault();
            e.stopPropagation();
            activeStickPointerId.current = e.pointerId;
            trySetCapture(e.currentTarget, e.pointerId);
            updateStick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (activeStickPointerId.current !== e.pointerId) return;
            updateStick(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (!shouldReleasePointer(activeStickPointerId.current, e.pointerId)) return;
            resetStick();
          }}
          onPointerCancel={(e) => {
            if (!shouldReleasePointer(activeStickPointerId.current, e.pointerId)) return;
            resetStick();
          }}
          onLostPointerCapture={(e) => {
            if (!shouldReleasePointer(activeStickPointerId.current, e.pointerId)) return;
            resetStick();
          }}
          role="application"
          aria-label={
            noseGearOnGround
              ? 'Nose wheel steering stick left and right'
              : 'Flight control stick for pitch and roll'
          }
          className={`pointer-events-auto relative flex h-24 w-24 shrink-0 sm:h-32 sm:w-32 touch-none select-none items-center justify-center rounded-full border bg-[#080e16]/82 transition-colors ${
            noseGearOnGround ? 'border-[#3cff82]/55' : 'border-white/18'
          }`}
        >
          {/* Crosshair guide lines */}
          <div className="pointer-events-none absolute inset-x-3 top-1/2 h-px -translate-y-1/2 bg-white/12" />
          {!noseGearOnGround && (
            <div className="pointer-events-none absolute inset-y-3 left-1/2 w-px -translate-x-1/2 bg-white/12" />
          )}
          {noseGearOnGround ? (
            <>
              <span className="pointer-events-none absolute top-1.5 font-mono text-[8px] sm:text-[9px] font-medium text-[#3cff82]">
                NWS
              </span>
              <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 font-mono text-[8px] sm:text-[9px] text-white/60">
                L
              </span>
              <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 font-mono text-[8px] sm:text-[9px] text-white/60">
                R
              </span>
            </>
          ) : (
            <>
              <span className="pointer-events-none absolute top-1 font-mono text-[8px] sm:text-[9px] text-white/45">
                DN
              </span>
              <span className="pointer-events-none absolute bottom-1 font-mono text-[8px] sm:text-[9px] text-white/45">
                UP
              </span>
            </>
          )}
          {/* Draggable stick knob (transformed directly via ref to avoid 60Hz re-renders) */}
          <div
            ref={knobRef}
            className="pointer-events-none flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-[#3cff82]/80 bg-[#0d1d16]/90 shadow-[0_0_12px_rgba(60,255,130,0.2)]"
          >
            <div className="h-2.5 w-2.5 rounded-full bg-[#3cff82]" />
          </div>
        </div>
      </div>
    </div>
  );
}
