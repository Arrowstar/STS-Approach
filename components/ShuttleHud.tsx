'use client';

import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { HudLiveSnapshot } from './ShuttleCanvas';
import { computeGuidanceDiamondPos, computeVelocityVectorPos } from '@/lib/hudMath';
import {
  FT_TO_M,
  MS_TO_KT,
  M_TO_NM,
  RUNWAY_HEADING_DEG,
  keasToTas,
  shortestAngleDiffDeg,
  speedOfSoundAtAltitude,
} from '@/lib/shuttlePhysics';
import { getRunwayConditionMeta } from '@/lib/weatherEffects';

import { getLandingSite } from '@/lib/sites';
import type { SiteId } from '@/lib/types';

export interface ShuttleHudHandle {
  update: (snap: HudLiveSnapshot) => void;
}

const HUD_GREEN = '#3cff82';
const HUD_AMBER = '#f5a623';
const HUD_RED = '#ef4444';
const PIXELS_PER_DEG = 5.6;

/**
 * Authentic NASA Space Shuttle Orbiter Collimated Head-Up Display (HUD).
 * Mutates SVG transforms and text nodes directly via refs for zero-lag 60Hz updates on mobile.
 */
const ShuttleHud = forwardRef<ShuttleHudHandle, { visible: boolean; showWindscreen?: boolean; siteId?: SiteId }>(
  function ShuttleHud({ visible, showWindscreen = true, siteId }, ref) {
  const initialSite = getLandingSite(siteId);
  const initialAltMslM = initialSite.elevationM + 6500 * FT_TO_M;
  const initialTasMs = keasToTas(290, initialAltMslM);
  const initialTasKt = initialTasMs * MS_TO_KT;
  const initialMach = initialTasMs / speedOfSoundAtAltitude(initialAltMslM);
  const initialMslFt = initialSite.elevationFt + 6500;
  const showInitialHighAlt = initialSite.elevationFt > 100;
  const pitchGroupRef = useRef<SVGGElement | null>(null);
  const velVecRef = useRef<SVGGElement | null>(null);
  const fdDiamondRef = useRef<SVGGElement | null>(null);
  const bankPtrRef = useRef<SVGGElement | null>(null);
  const headingTextRef = useRef<SVGTextElement | null>(null);
  const headingTapeRef = useRef<SVGGElement | null>(null);
  const rwyDesignatorRef = useRef<SVGTextElement | null>(null);
  const airspeedTextRef = useRef<SVGTextElement | null>(null);
  const machTextRef = useRef<SVGTextElement | null>(null);
  const tasTextRef = useRef<SVGTextElement | null>(null);
  const altTextRef = useRef<SVGTextElement | null>(null);
  const vsTextRef = useRef<SVGTextElement | null>(null);
  const distTextRef = useRef<SVGTextElement | null>(null);
  const mslTextRef = useRef<SVGTextElement | null>(null);
  const sbBarRef = useRef<SVGRectElement | null>(null);
  const sbTextRef = useRef<SVGTextElement | null>(null);
  const gTextRef = useRef<SVGTextElement | null>(null);
  const aoaTextRef = useRef<SVGTextElement | null>(null);
  const gearTextRef = useRef<SVGTextElement | null>(null);
  const chuteTextRef = useRef<SVGTextElement | null>(null);
  const rwyTextRef = useRef<SVGTextElement | null>(null);
  const phaseTextRef = useRef<SVGTextElement | null>(null);
  const locDiamondRef = useRef<SVGGElement | null>(null);
  const gsDiamondRef = useRef<SVGGElement | null>(null);
  const windTextRef = useRef<SVGTextElement | null>(null);
  const windArrowRef = useRef<SVGGElement | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    const check = () => setIsPortrait(window.innerWidth < window.innerHeight * 0.9);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useImperativeHandle(ref, () => ({
    update(snap: HudLiveSnapshot) {
      if (!pitchGroupRef.current) return;

      // Rotate entire pitch ladder around boresight (0, 0) by -rollDeg (right wing down tilts horizon CCW)
      // and translate vertically by +pitchDeg * PIXELS_PER_DEG
      const pitchShiftY = snap.pitchDeg * PIXELS_PER_DEG;
      pitchGroupRef.current.setAttribute(
        'transform',
        `rotate(${(-snap.rollDeg).toFixed(2)}) translate(0 ${pitchShiftY.toFixed(1)})`
      );

      // Velocity Vector (Flight Path Marker)
      const vv = computeVelocityVectorPos({
        pitchDeg: snap.pitchDeg,
        rollDeg: snap.rollDeg,
        flightPathAngleDeg: snap.flightPathAngleDeg,
        guidancePitchCmdDeg: snap.guidancePitchCmdDeg,
        guidanceRollCmdDeg: snap.guidanceRollCmdDeg,
        headingDeg: snap.headingDeg,
        sideslipDeg: snap.sideslipDeg,
        pixelsPerDeg: PIXELS_PER_DEG,
      });
      const clampedVvx = Math.max(-135, Math.min(135, vv.x));
      const clampedVvy = Math.max(-95, Math.min(95, vv.y));
      velVecRef.current?.setAttribute(
        'transform',
        `translate(${clampedVvx.toFixed(1)} ${clampedVvy.toFixed(1)})`
      );

      // Flight Director Guidance Diamond
      const fd = computeGuidanceDiamondPos({
        pitchDeg: snap.pitchDeg,
        rollDeg: snap.rollDeg,
        flightPathAngleDeg: snap.flightPathAngleDeg,
        guidancePitchCmdDeg: snap.guidancePitchCmdDeg,
        guidanceRollCmdDeg: snap.guidanceRollCmdDeg,
        headingDeg: snap.headingDeg,
        pixelsPerDeg: PIXELS_PER_DEG,
      });
      fdDiamondRef.current?.setAttribute(
        'transform',
        `translate(${fd.x.toFixed(1)} ${fd.y.toFixed(1)})`
      );

      // Bottom bank angle pointer triangle
      const bankClamped = Math.max(-45, Math.min(45, snap.rollDeg));
      bankPtrRef.current?.setAttribute('transform', `rotate(${bankClamped.toFixed(1)} 0 0)`);

      // Heading tape shift relative to active runway heading reference
      const hdgRounded = Math.round(snap.headingDeg);
      if (headingTextRef.current) {
        headingTextRef.current.textContent = String(hdgRounded).padStart(3, '0');
      }
      if (rwyDesignatorRef.current) {
        rwyDesignatorRef.current.textContent = snap.runwayDesignator ?? '15';
      }
      const refHeading = snap.headingRefDeg ?? RUNWAY_HEADING_DEG;
      const hdgDelta = shortestAngleDiffDeg(refHeading, snap.headingDeg);
      const rwyTickX = Math.max(-78, Math.min(78, hdgDelta * 2.2));
      headingTapeRef.current?.setAttribute('transform', `translate(${rwyTickX.toFixed(1)} 0)`);

      // Left airspeed / Mach / TAS / Speedbrake / AoA / G
      if (airspeedTextRef.current) {
        airspeedTextRef.current.textContent = String(Math.round(snap.keas));
      }
      if (machTextRef.current) {
        machTextRef.current.textContent = `M ${snap.mach.toFixed(2)}`;
      }
      if (tasTextRef.current) {
        const showTas =
          snap.tasKt !== undefined &&
          ((snap.elevationFt ?? 0) > 100 || Math.abs(snap.tasKt - snap.keas) >= 2);
        tasTextRef.current.textContent = showTas ? `T ${Math.round(snap.tasKt!)}` : '';
      }
      if (aoaTextRef.current) {
        aoaTextRef.current.textContent = `α ${snap.aoaDeg.toFixed(1)}°`;
      }
      if (gTextRef.current) {
        gTextRef.current.textContent = `${snap.gLoad.toFixed(1)} G`;
      }
      const sbPct = Math.round(snap.speedbrake * 100);
      if (sbBarRef.current) {
        const h = Math.max(0, snap.speedbrake * 54);
        sbBarRef.current.setAttribute('height', h.toFixed(1));
        sbBarRef.current.setAttribute('y', (27 - h).toFixed(1));
      }
      if (sbTextRef.current) {
        sbTextRef.current.textContent = `SB ${sbPct}%`;
      }

      // Right altitude / vertical velocity / distance to threshold
      if (altTextRef.current) {
        altTextRef.current.textContent = Math.round(snap.altFt).toLocaleString('en-US');
      }
      if (vsTextRef.current) {
        const vs = snap.sinkRateFps;
        vsTextRef.current.textContent = `${vs >= 0 ? '-' : '+'}${Math.abs(vs).toFixed(1)} FPS`;
        const critical = !snap.mainGearOnGround && snap.altFt < 300 && vs > 9.6;
        const caution = !snap.mainGearOnGround && snap.altFt < 300 && vs > 6.5;
        vsTextRef.current.setAttribute('fill', critical ? HUD_RED : caution ? HUD_AMBER : HUD_GREEN);
      }
      if (distTextRef.current) {
        const distFt = snap.distanceToThresholdFt;
        if (Math.abs(distFt) > 6076) {
          distTextRef.current.textContent = `${(distFt * (1 / 3.28084) * M_TO_NM).toFixed(1)} NM`;
        } else {
          distTextRef.current.textContent = `${Math.round(distFt)} FT`;
        }
      }
      if (mslTextRef.current) {
        if ((snap.elevationFt ?? 0) > 100 && snap.altMslFt !== undefined) {
          mslTextRef.current.textContent = `MSL ${Math.round(snap.altMslFt).toLocaleString('en-US')}`;
        } else {
          mslTextRef.current.textContent = '';
        }
      }

      // Status callouts
      if (gearTextRef.current) {
        const gearLabel =
          snap.gearExtension >= 0.95 ? 'GEAR DN' : snap.gearExtension > 0.05 ? 'GEAR TRN' : 'GEAR UP';
        gearTextRef.current.textContent = gearLabel;
        const warnGear = !snap.mainGearOnGround && snap.altFt < 550 && snap.gearExtension < 0.95;
        gearTextRef.current.setAttribute('fill', warnGear ? HUD_AMBER : HUD_GREEN);
      }
      if (chuteTextRef.current) {
        const chuteLabel =
          snap.chuteState === 2
            ? 'CHUTE JET'
            : snap.chuteState > 0.05
              ? 'CHUTE DEP'
              : 'CHUTE STW';
        chuteTextRef.current.textContent = chuteLabel;
      }
      if (rwyTextRef.current) {
        if (snap.hydroplaning) {
          rwyTextRef.current.textContent = 'HYDROPLN';
          rwyTextRef.current.setAttribute('fill', HUD_RED);
        } else {
          const meta = getRunwayConditionMeta(snap.runwayCondition ?? 'dry');
          rwyTextRef.current.textContent = meta.hudTag;
          rwyTextRef.current.setAttribute(
            'fill',
            snap.runwayCondition === 'standing' ? HUD_AMBER : HUD_GREEN
          );
        }
      }
      if (phaseTextRef.current) {
        phaseTextRef.current.textContent = snap.calloutText;
        const isAlert =
          snap.calloutText.includes('GEAR') || snap.calloutText.includes('IMPACT');
        phaseTextRef.current.setAttribute('fill', isAlert ? HUD_AMBER : HUD_GREEN);
      }

      // Localizer centerline & glideslope deviation diamonds
      const locShift = Math.max(-56, Math.min(56, (-snap.crossTrackErrorFt / 350) * 56));
      locDiamondRef.current?.setAttribute('transform', `translate(${locShift.toFixed(1)} 0)`);
      const gsShift = Math.max(-44, Math.min(44, snap.guidanceGlideslopeDeg * 7));
      gsDiamondRef.current?.setAttribute('transform', `translate(0 ${gsShift.toFixed(1)})`);

      // Wind indicator (arrow points where wind blows relative to heading)
      if (windTextRef.current) {
        windTextRef.current.textContent = `${String(Math.round(snap.windDirDeg)).padStart(3, '0')}° / ${Math.round(snap.windSpeedKt)} KT`;
      }
      if (windArrowRef.current) {
        const relBlowDeg = snap.windDirDeg - snap.headingDeg + 180;
        windArrowRef.current.setAttribute('transform', `rotate(${relBlowDeg.toFixed(0)})`);
      }
    },
  }));

  if (!visible) return null;

  const pitchRungs = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25];

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Subtle Shuttle Forward Cockpit Windscreen Frame (minimal framing, >88% unobstructed) */}
      {showWindscreen && (
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full opacity-90"
          aria-hidden="true"
        >
          {/* Thin top overhead brow */}
          <path d="M0,0 L1440,0 L1440,26 L1240,46 L200,46 L0,26 Z" fill="#0b1017" />
          {/* Angled outer left/right windscreen mullions */}
          <path d="M0,0 L86,0 L28,900 L0,900 Z" fill="#0b1017" />
          <path d="M1440,0 L1354,0 L1412,900 L1440,900 Z" fill="#0b1017" />
          {/* Subtle bottom glareshield lip */}
          <path d="M0,884 L1440,884 L1440,900 L0,900 Z" fill="#0b1017" />
          {/* Combiner glass subtle inner frame notches (top corners only) */}
          <path
            d="M460,54 L486,44 L954,44 L980,54"
            fill="none"
            stroke="rgba(60,255,130,0.16)"
            strokeWidth="1.2"
          />
        </svg>
      )}

      {/* Authentic Collimated Green Phosphor HUD Symbology */}
      <svg
        viewBox={isPortrait ? '-285 -270 570 540' : '-360 -210 720 420'}
        preserveAspectRatio="xMidYMid meet"
        className="hud-stroke absolute inset-0 w-full h-full font-mono"
        aria-label="Space Shuttle Heads Up Display"
      >
        <defs>
          <clipPath id="hud-ladder-clip">
            <rect x="-155" y="-128" width="310" height="256" />
          </clipPath>
        </defs>

        {/* TOP HEADING TAPE */}
        <g transform="translate(0, -158)">
          <line x1="-90" y1="12" x2="90" y2="12" stroke={HUD_GREEN} strokeWidth="1.1" opacity="0.7" />
          <g ref={headingTapeRef}>
            {/* Active runway magnetic reference carat */}
            <polygon points="0,12 -4,19 4,19" fill={HUD_GREEN} />
            <text ref={rwyDesignatorRef} x="0" y="29" textAnchor="middle" fill={HUD_GREEN} fontSize="7" opacity="0.85">
              {initialSite.runwayDesignator}
            </text>
          </g>
          {/* Current Heading Box */}
          <rect x="-22" y="-10" width="44" height="17" fill="rgba(4,12,8,0.45)" stroke={HUD_GREEN} strokeWidth="1.2" />
          <text
            ref={headingTextRef}
            x="0"
            y="2.5"
            textAnchor="middle"
            fill={HUD_GREEN}
            fontSize="11.5"
            fontWeight="600"
          >
            {String(initialSite.headingDeg).padStart(3, '0')}
          </text>
          {/* Wind vector badge top-right of heading tape */}
          <g transform="translate(132, 0)">
            <g ref={windArrowRef}>
              <line x1="0" y1="7" x2="0" y2="-7" stroke={HUD_GREEN} strokeWidth="1.3" />
              <polyline points="-3,-3 0,-7 3,-3" fill="none" stroke={HUD_GREEN} strokeWidth="1.3" />
            </g>
            <text ref={windTextRef} x="14" y="3.5" fill={HUD_GREEN} fontSize="8.5" textAnchor="start">
              135° / 06 KT
            </text>
          </g>
          {/* Active phase / command cue top-left of heading tape */}
          <text
            ref={phaseTextRef}
            x="-120"
            y="3.5"
            fill={HUD_GREEN}
            fontSize="9.5"
            fontWeight="600"
            textAnchor="end"
          >
            OUTER GS 19°
          </text>
        </g>

        {/* CENTER PITCH LADDER (clipped to combiner glass window) */}
        <g clipPath="url(#hud-ladder-clip)">
          <g ref={pitchGroupRef}>
            {pitchRungs.map((deg) => {
              const y = -deg * PIXELS_PER_DEG;
              const isHorizon = deg === 0;
              const isNeg = deg < 0;
              const halfW = isHorizon ? 142 : 46;
              const tickDir = isNeg ? -1 : 1;
              return (
                <g key={deg} transform={`translate(0 ${y})`}>
                  {isHorizon ? (
                    <>
                      <line x1={-halfW} y1="0" x2="-24" y2="0" stroke={HUD_GREEN} strokeWidth="1.4" />
                      <line x1="24" y1="0" x2={halfW} y2="0" stroke={HUD_GREEN} strokeWidth="1.4" />
                    </>
                  ) : (
                    <>
                      <line
                        x1={-halfW}
                        y1="0"
                        x2="-20"
                        y2="0"
                        stroke={HUD_GREEN}
                        strokeWidth={deg === -20 ? '1.3' : '1.0'}
                        strokeDasharray={isNeg ? '5 3' : undefined}
                        opacity={deg === -20 ? 1 : 0.78}
                      />
                      <line
                        x1={-halfW}
                        y1="0"
                        x2={-halfW}
                        y2={tickDir * 6}
                        stroke={HUD_GREEN}
                        strokeWidth="1.0"
                      />
                      <line
                        x1="20"
                        y1="0"
                        x2={halfW}
                        y2="0"
                        stroke={HUD_GREEN}
                        strokeWidth={deg === -20 ? '1.3' : '1.0'}
                        strokeDasharray={isNeg ? '5 3' : undefined}
                        opacity={deg === -20 ? 1 : 0.78}
                      />
                      <line
                        x1={halfW}
                        y1="0"
                        x2={halfW}
                        y2={tickDir * 6}
                        stroke={HUD_GREEN}
                        strokeWidth="1.0"
                      />
                      <text
                        x={-halfW - 5}
                        y="3"
                        fill={HUD_GREEN}
                        fontSize="8"
                        textAnchor="end"
                        opacity="0.85"
                      >
                        {deg}
                      </text>
                      <text
                        x={halfW + 5}
                        y="3"
                        fill={HUD_GREEN}
                        fontSize="8"
                        textAnchor="start"
                        opacity="0.85"
                      >
                        {deg}
                      </text>
                    </>
                  )}
                </g>
              );
            })}

            {/* Special -19° Space Shuttle Outer Glideslope Dashed Reference */}
            <g transform={`translate(0 ${19 * PIXELS_PER_DEG})`}>
              <line
                x1="-74"
                y1="0"
                x2="-26"
                y2="0"
                stroke={HUD_GREEN}
                strokeWidth="1.4"
                strokeDasharray="3 3"
              />
              <line
                x1="26"
                y1="0"
                x2="74"
                y2="0"
                stroke={HUD_GREEN}
                strokeWidth="1.4"
                strokeDasharray="3 3"
              />
              <text x="79" y="2.5" fill={HUD_GREEN} fontSize="7.2" textAnchor="start">
                OGS
              </text>
            </g>
          </g>
        </g>

        {/* Fixed Boresight Waterline Symbol */}
        <g stroke={HUD_GREEN} strokeWidth="1.35" fill="none">
          <line x1="-18" y1="0" x2="-7" y2="0" />
          <line x1="-7" y1="0" x2="-3.5" y2="4.5" />
          <line x1="-3.5" y1="4.5" x2="0" y2="0" />
          <line x1="0" y1="0" x2="3.5" y2="4.5" />
          <line x1="3.5" y1="4.5" x2="7" y2="0" />
          <line x1="7" y1="0" x2="18" y2="0" />
        </g>

        {/* Flight Director Guidance Diamond */}
        <g ref={fdDiamondRef}>
          <polygon
            points="0,-9 9,0 0,9 -9,0"
            fill="none"
            stroke={HUD_GREEN}
            strokeWidth="1.5"
          />
          <circle cx="0" cy="0" r="1.4" fill={HUD_GREEN} />
        </g>

        {/* Velocity Vector (Flight Path Marker) */}
        <g ref={velVecRef} stroke={HUD_GREEN} strokeWidth="1.65" fill="none">
          <circle cx="0" cy="0" r="6" />
          <line x1="-16" y1="0" x2="-6" y2="0" />
          <line x1="6" y1="0" x2="16" y2="0" />
          <line x1="0" y1="-6" x2="0" y2="-13" />
        </g>

        {/* LEFT AIRSPEED, MACH, SPEEDBRAKE, AOA, G-LOAD */}
        <g transform="translate(-218, 0)">
          {/* Airspeed box */}
          <rect
            x="-46"
            y="-13"
            width="52"
            height="24"
            fill="rgba(4,12,8,0.48)"
            stroke={HUD_GREEN}
            strokeWidth="1.4"
          />
          <polygon points="6,-4 12,0 6,4" fill={HUD_GREEN} />
          <text
            ref={airspeedTextRef}
            x="1"
            y="3.5"
            fill={HUD_GREEN}
            fontSize="14.5"
            fontWeight="700"
            textAnchor="end"
          >
            290
          </text>
          <text x="-46" y="-18" fill={HUD_GREEN} fontSize="8" opacity="0.82">
            KEAS
          </text>

          {/* Vertical Speedbrake Bar right next to airspeed */}
          <g transform="translate(22, 0)">
            <rect
              x="-3"
              y="-27"
              width="6"
              height="54"
              fill="none"
              stroke={HUD_GREEN}
              strokeWidth="1.0"
              opacity="0.7"
            />
            <rect ref={sbBarRef} x="-2" y="10" width="4" height="17" fill={HUD_GREEN} />
            <text
              ref={sbTextRef}
              x="0"
              y="39"
              textAnchor="middle"
              fill={HUD_GREEN}
              fontSize="7.5"
            >
              SB 30%
            </text>
          </g>

          <text ref={machTextRef} x="-46" y="27" fill={HUD_GREEN} fontSize="9.5">
            {`M ${initialMach.toFixed(2)}`}
          </text>
          <text ref={tasTextRef} x="-46" y="40" fill={HUD_GREEN} fontSize="8.5" opacity="0.9">
            {showInitialHighAlt ? `T ${Math.round(initialTasKt)}` : ''}
          </text>
          <text ref={aoaTextRef} x="-46" y="54" fill={HUD_GREEN} fontSize="9.5">
            α 7.5°
          </text>
          <text ref={gTextRef} x="-46" y="68" fill={HUD_GREEN} fontSize="9.5">
            1.0 G
          </text>
        </g>

        {/* RIGHT ALTITUDE, VERTICAL SPEED, DISTANCE TO THRESHOLD */}
        <g transform="translate(218, 0)">
          {/* Vertical glideslope deviation scale inside right tape */}
          <g transform="translate(-32, 0)">
            <line x1="0" y1="-46" x2="0" y2="46" stroke={HUD_GREEN} strokeWidth="0.9" opacity="0.5" />
            <line x1="-4" y1="0" x2="4" y2="0" stroke={HUD_GREEN} strokeWidth="1.2" />
            <circle cx="0" cy="-22" r="1.4" fill={HUD_GREEN} opacity="0.7" />
            <circle cx="0" cy="22" r="1.4" fill={HUD_GREEN} opacity="0.7" />
            <g ref={gsDiamondRef}>
              <polygon points="0,-5 5,0 0,5 -5,0" fill={HUD_GREEN} />
            </g>
          </g>

          {/* Altitude box */}
          <rect
            x="-6"
            y="-13"
            width="64"
            height="24"
            fill="rgba(4,12,8,0.48)"
            stroke={HUD_GREEN}
            strokeWidth="1.4"
          />
          <polygon points="-6,-4 -12,0 -6,4" fill={HUD_GREEN} />
          <text
            ref={altTextRef}
            x="53"
            y="3.5"
            fill={HUD_GREEN}
            fontSize="13.5"
            fontWeight="700"
            textAnchor="end"
          >
            6,500
          </text>
          <text x="58" y="-18" fill={HUD_GREEN} fontSize="8" textAnchor="end" opacity="0.82">
            AGL FT
          </text>

          <text ref={vsTextRef} x="58" y="27" fill={HUD_GREEN} fontSize="9.5" textAnchor="end">
            -145 FPS
          </text>
          <text ref={distTextRef} x="58" y="42" fill={HUD_GREEN} fontSize="9.5" textAnchor="end">
            4.0 NM
          </text>
          <text ref={mslTextRef} x="58" y="54" fill={HUD_GREEN} fontSize="7.8" opacity="0.85" textAnchor="end">
            {showInitialHighAlt ? `MSL ${Math.round(initialMslFt).toLocaleString('en-US')}` : ''}
          </text>
          <text ref={gearTextRef} x="58" y="68" fill={HUD_GREEN} fontSize="9" fontWeight="600" textAnchor="end">
            GEAR UP
          </text>
          <text ref={chuteTextRef} x="58" y="81" fill={HUD_GREEN} fontSize="8.5" textAnchor="end">
            CHUTE STW
          </text>
          <text ref={rwyTextRef} x="58" y="94" fill={HUD_AMBER} fontSize="8.2" fontWeight="600" textAnchor="end" />
        </g>

        {/* BOTTOM BANK SCALE ARC & LOCALIZER DEVIATION */}
        <g transform="translate(0, 122)">
          {/* Curved bank reference ticks */}
          <path
            d="M -62 -20 A 66 66 0 0 0 62 -20"
            fill="none"
            stroke={HUD_GREEN}
            strokeWidth="1.0"
            opacity="0.6"
          />
          {[-45, -30, -15, 0, 15, 30, 45].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const r1 = 62;
            const r2 = deg === 0 ? 54 : 57;
            const x1 = Math.sin(rad) * r1;
            const y1 = Math.cos(rad) * r1 - 66;
            const x2 = Math.sin(rad) * r2;
            const y2 = Math.cos(rad) * r2 - 66;
            return (
              <line
                key={deg}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={HUD_GREEN}
                strokeWidth={deg === 0 ? '1.5' : '1.0'}
              />
            );
          })}
          {/* Rotating bank angle pointer */}
          <g transform="translate(0, -66)">
            <g ref={bankPtrRef}>
              <polygon points="0,56 -4,49 4,49" fill={HUD_GREEN} />
            </g>
          </g>

          {/* Localizer Centerline Deviation Bar */}
          <g transform="translate(0, 26)">
            <line x1="-60" y1="0" x2="60" y2="0" stroke={HUD_GREEN} strokeWidth="0.9" opacity="0.55" />
            <line x1="0" y1="-5" x2="0" y2="5" stroke={HUD_GREEN} strokeWidth="1.2" />
            <circle cx="-30" cy="0" r="1.4" fill={HUD_GREEN} opacity="0.7" />
            <circle cx="30" cy="0" r="1.4" fill={HUD_GREEN} opacity="0.7" />
            <g ref={locDiamondRef}>
              <polygon points="0,-5 5,0 0,5 -5,0" fill={HUD_GREEN} />
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
});

export default ShuttleHud;
