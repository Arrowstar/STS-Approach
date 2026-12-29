'use client';

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  GEAR_HEIGHT_M,
  M_TO_FT,
  createInitialShuttleState,
  snapshotReplayFrame,
  stepShuttlePhysics,
} from '@/lib/shuttlePhysics';
import { createSiteWorld } from '@/lib/scene/createSiteWorld';
import type { SiteWorldHandle } from '@/lib/scene/worldTypes';
import { DEFAULT_SITE_ID, getLandingSite, parseSiteIdParam } from '@/lib/sites';
import { buildRainSystem } from '@/lib/scene/rainSystem';
import { buildShuttleOrbiter } from '@/lib/scene/shuttleModel';
import { computeOrbiterRenderY } from '@/lib/scene/shuttleGeometry';
import { createContactShadowTexture, createSmokeTexture } from '@/lib/scene/textures';
import { computeRunwayFriction } from '@/lib/weatherEffects';
import { ShuttleAudioEngine } from '@/lib/audioEngine';
import {
  WEATHER_PRESETS,
  type AppScreen,
  type ControlInput,
  type ReplayFrame,
  type RunwayConditionId,
  type ShuttleState,
  type SiteId,
  type StartPointId,
  type TimeOfDayId,
  type WeatherConfig,
} from '@/lib/types';

export type ReplayCameraMode = 'chase' | 'tower' | 'side' | 'cockpit' | 'orbit';

export interface HudLiveSnapshot {
  screen: AppScreen;
  pitchDeg: number;
  rollDeg: number;
  yawDeg: number;
  headingDeg: number;
  keas: number;
  groundSpeedKt: number;
  mach: number;
  altFt: number;
  sinkRateFps: number;
  gLoad: number;
  aoaDeg: number;
  sideslipDeg: number;
  flightPathAngleDeg: number;
  distanceToThresholdFt: number;
  crossTrackErrorFt: number;
  speedbrake: number;
  gearExtension: number;
  chuteState: number;
  windSpeedKt: number;
  windDirDeg: number;
  guidanceRollCmdDeg: number;
  guidancePitchCmdDeg: number;
  guidanceCrossTrackDeg: number;
  guidanceGlideslopeDeg: number;
  phase: ShuttleState['phase'];
  calloutText: string;
  mainGearOnGround: boolean;
  noseGearOnGround: boolean;
  brakesActive: boolean;
  runwayCondition: RunwayConditionId;
  hydroplaning: boolean;
  siteId?: SiteId;
  runwayDesignator?: string;
  headingRefDeg?: number;
  elevationFt?: number;
  tasKt?: number;
  altMslFt?: number;
}

interface ShuttleCanvasProps {
  screen: AppScreen;
  siteId?: SiteId;
  startPoint: StartPointId;
  timeOfDay: TimeOfDayId;
  weather: WeatherConfig;
  showHacGuide: boolean;
  flightRunId: number;
  muted: boolean;
  inputRef: React.MutableRefObject<ControlInput>;
  replayFramesRef: React.MutableRefObject<ReplayFrame[]>;
  replayCursorRef: React.MutableRefObject<{
    playing: boolean;
    speed: number;
    time: number;
    cameraMode: ReplayCameraMode;
  }>;
  onHudTick: (snap: HudLiveSnapshot) => void;
  onFlightComplete: (finalState: ShuttleState, frames: ReplayFrame[]) => void;
  onReplayTimeTick: (time: number, frame: ReplayFrame | null) => void;
  onAudioRef?: (engine: ShuttleAudioEngine | null) => void;
  flightCameraMode?: 'cockpit' | 'chase';
}

const SMOKE_COUNT = 48;
const PHYSICS_STEP = 1 / 60;

// Pre-allocated math helpers outside render loop (zero GC)
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _camOffset = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _lookAtPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();

export default function ShuttleCanvas({
  screen,
  siteId = DEFAULT_SITE_ID,
  startPoint,
  timeOfDay,
  weather,
  showHacGuide,
  flightRunId,
  muted,
  inputRef,
  replayFramesRef,
  replayCursorRef,
  onHudTick,
  onFlightComplete,
  onReplayTimeTick,
  onAudioRef,
  flightCameraMode = 'cockpit',
}: ShuttleCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Store changing React props in refs so WebGLRenderer mounts exactly once
  const screenRef = useRef(screen);
  const siteIdRef = useRef<SiteId>(siteId);
  const startPointRef = useRef(startPoint);
  const timeOfDayRef = useRef(timeOfDay);
  const weatherRef = useRef(weather);
  const showHacRef = useRef(showHacGuide);
  const mutedRef = useRef(muted);
  const onHudTickRef = useRef(onHudTick);
  const onFlightCompleteRef = useRef(onFlightComplete);
  const onReplayTimeTickRef = useRef(onReplayTimeTick);
  const flightCameraModeRef = useRef<'cockpit' | 'chase'>(flightCameraMode);

  useEffect(() => {
    screenRef.current = screen;
    startPointRef.current = startPoint;
    timeOfDayRef.current = timeOfDay;
    weatherRef.current = weather;
    showHacRef.current = showHacGuide;
    mutedRef.current = muted;
    onHudTickRef.current = onHudTick;
    onFlightCompleteRef.current = onFlightComplete;
    onReplayTimeTickRef.current = onReplayTimeTick;
    flightCameraModeRef.current = flightCameraMode;
  });

  const shuttleStateRef = useRef<ShuttleState>(createInitialShuttleState(startPoint, weather, siteId));
  const lastRunIdRef = useRef<number>(flightRunId);
  const resetRequestedRef = useRef<boolean>(false);
  const weatherDirtyRef = useRef<boolean>(true);
  const worldDirtyRef = useRef<boolean>(false);
  const replayPathDirtyRef = useRef<boolean>(true);
  const refreshLightingRef = useRef<(() => void) | null>(null);
  const initializedSiteRef = useRef<boolean>(false);

  useEffect(() => {
    if (!initializedSiteRef.current) {
      initializedSiteRef.current = true;
      return;
    }
    if (siteIdRef.current !== siteId) {
      siteIdRef.current = siteId;
      worldDirtyRef.current = true;
      weatherDirtyRef.current = true;
      resetRequestedRef.current = true;
      replayPathDirtyRef.current = true;
    }
  }, [siteId]);

  useEffect(() => {
    timeOfDayRef.current = timeOfDay;
    weatherRef.current = weather;
    weatherDirtyRef.current = true;
    refreshLightingRef.current?.();
  }, [weather, timeOfDay]);

  useEffect(() => {
    if (flightRunId !== lastRunIdRef.current) {
      lastRunIdRef.current = flightRunId;
      resetRequestedRef.current = true;
      replayPathDirtyRef.current = true;
    }
  }, [flightRunId]);

  useEffect(() => {
    if (screen === 'replay') {
      replayPathDirtyRef.current = true;
    }
  }, [screen]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL (SwiftShader/llvmpipe) to keep software rendering fast & stable
    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const audio = new ShuttleAudioEngine();
    onAudioRef?.(audio);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'shuttle-webgl-canvas');
    container.appendChild(canvas);

    const anisotropy = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      2.0,
      46000
    );

    // Studio/outdoor PMREM environment reflections so metallic nozzles/glass look real
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Balanced warm Florida sun key light + subdued cool sky/ground fill
    const hemiLight = new THREE.HemisphereLight(0xcbe2fb, 0x3c4d30, 0.68);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff0d2, 2.05);
    sunLight.position.set(1860, 1080, -2100);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 200;
      sunLight.shadow.camera.far = 6500;
      const d = 1200;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0005;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x9ec5f8, 0.55);
    rimLight.position.set(-900, 400, 1200);
    scene.add(rimLight);

    // Seed initial landing site from URL query string before building initial 3D world
    if (typeof window !== 'undefined') {
      const initialSite = parseSiteIdParam(new URLSearchParams(window.location.search).get('site'));
      if (initialSite) {
        siteIdRef.current = initialSite;
      }
    }
    let activeWorldSiteId: SiteId = siteIdRef.current;
    canvas.dataset.siteId = activeWorldSiteId;

    // Build landing site world & cache built worlds for instant (<1 ms) repeat switches
    const worldCache = new Map<SiteId, SiteWorldHandle>();
    let world: SiteWorldHandle = createSiteWorld(activeWorldSiteId, anisotropy, isSoftwareGl);
    worldCache.set(activeWorldSiteId, world);
    scene.add(world.group);

    const shuttle = buildShuttleOrbiter(anisotropy);
    scene.add(shuttle.group);

    // 3D Falling Rain Streak System (single draw call centered on camera)
    const rainSystem = buildRainSystem();
    scene.add(rainSystem.object);

    // Orbiter nose-gear landing light illuminating Runway 15 concrete during night approach/rollout
    const landingSpot = new THREE.SpotLight(0xfff4d6, 0, 260, Math.PI / 7, 0.55, 1.0);
    scene.add(landingSpot);
    scene.add(landingSpot.target);

    // Soft radial contact shadow grounded beneath the Orbiter
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(34, 44);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.position.y = 0.24;
    scene.add(contactShadow);

    // Soft radial contact shadow beneath the deployed/jettisoned 40-ft ring-sail canopy
    const chuteShadowGeo = new THREE.PlaneGeometry(14, 14);
    chuteShadowGeo.rotateX(-Math.PI / 2);
    const chuteShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const chuteShadow = new THREE.Mesh(chuteShadowGeo, chuteShadowMat);
    chuteShadow.position.y = 0.23;
    chuteShadow.visible = false;
    scene.add(chuteShadow);

    // Pooled Touchdown Smoke Ring Buffer (InstancedMesh)
    const smokeTex = createSmokeTexture();
    const smokeGeo = new THREE.PlaneGeometry(1, 1);
    const smokeMat = new THREE.MeshBasicMaterial({
      map: smokeTex,
      color: getLandingSite(activeWorldSiteId).dustTintHex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const smokeInst = new THREE.InstancedMesh(smokeGeo, smokeMat, SMOKE_COUNT);
    smokeInst.frustumCulled = false;
    scene.add(smokeInst);

    const smokeParticles = Array.from({ length: SMOKE_COUNT }, () => ({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 1.5,
      scale: 1,
    }));
    let smokeCursor = 0;

    const spawnSmoke = (x: number, y: number, z: number, count: number, spread = 4) => {
      for (let i = 0; i < count; i++) {
        const p = smokeParticles[smokeCursor];
        smokeCursor = (smokeCursor + 1) % SMOKE_COUNT;
        p.active = true;
        p.x = x + (Math.random() - 0.5) * spread;
        p.y = y + 0.6 + Math.random() * 0.8;
        p.z = z + (Math.random() - 0.5) * spread;
        p.vx = (Math.random() - 0.5) * 6;
        p.vy = 1.8 + Math.random() * 3.5;
        p.vz = (Math.random() - 0.5) * 4;
        p.age = 0;
        p.maxAge = 1.2 + Math.random() * 1.1;
        p.scale = 4 + Math.random() * 5;
      }
    };

    // Replay 3D Trajectory Ribbon + Touchdown Marker Pin
    const replayGroup = new THREE.Group();
    replayGroup.visible = false;
    scene.add(replayGroup);
    let replayRibbon: THREE.Line | null = null;
    const tdMarkerGeo = new THREE.CylinderGeometry(0.6, 0.6, 48, 8);
    tdMarkerGeo.translate(0, 24, 0);
    const tdMarkerMat = new THREE.MeshBasicMaterial({ color: 0xf5a623 });
    const tdMarkerPin = new THREE.Mesh(tdMarkerGeo, tdMarkerMat);
    const tdRingGeo = new THREE.RingGeometry(8, 12, 24);
    tdRingGeo.rotateX(-Math.PI / 2);
    const tdRing = new THREE.Mesh(tdRingGeo, tdMarkerMat);
    tdRing.position.y = 0.25;
    replayGroup.add(tdMarkerPin, tdRing);

    const rebuildReplayPath = () => {
      if (replayRibbon) {
        replayGroup.remove(replayRibbon);
        replayRibbon.geometry.dispose();
        (replayRibbon.material as THREE.Material).dispose();
        replayRibbon = null;
      }
      const frames = replayFramesRef.current;
      if (frames.length < 2) return;
      const positions = new Float32Array(frames.length * 3);
      const colors = new Float32Array(frames.length * 3);
      let tdFrame: ReplayFrame | null = null;

      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        positions[i * 3] = f.x;
        positions[i * 3 + 1] = f.y;
        positions[i * 3 + 2] = f.z;

        // Color path by phase / sink rate (red warning if steep > 10 fps near ground!)
        if (f.mainGearOnGround) {
          colors[i * 3] = 0.96; colors[i * 3 + 1] = 0.65; colors[i * 3 + 2] = 0.14;
          if (!tdFrame) tdFrame = f;
        } else if (f.altFt < 300 && f.sinkRateFps > 9.6) {
          colors[i * 3] = 0.95; colors[i * 3 + 1] = 0.26; colors[i * 3 + 2] = 0.26;
        } else if (f.phase === 'PRE_FLARE' || f.phase === 'IGS' || f.phase === 'FLARE') {
          colors[i * 3] = 0.24; colors[i * 3 + 1] = 1.0; colors[i * 3 + 2] = 0.51;
        } else {
          colors[i * 3] = 0.24; colors[i * 3 + 1] = 0.74; colors[i * 3 + 2] = 0.98;
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.LineBasicMaterial({ vertexColors: true, linewidth: 2 });
      replayRibbon = new THREE.Line(geo, mat);
      replayGroup.add(replayRibbon);

      if (tdFrame) {
        tdMarkerPin.visible = true;
        tdRing.visible = true;
        tdMarkerPin.position.set(tdFrame.x, 0, tdFrame.z);
        tdRing.position.set(tdFrame.x, 0.25, tdFrame.z);
      } else {
        tdMarkerPin.visible = false;
        tdRing.visible = false;
      }

      // Cache exact timestamp when chute first transitioned to jettisoned (state 2)
      replayJettisonTime = null;
      for (let i = 0; i < frames.length; i++) {
        if (frames[i].chuteState >= 1.95) {
          replayJettisonTime = frames[i].t;
          break;
        }
      }
    };

    // Interactive orbit camera drag angles for replay 'orbit' mode
    let orbitYaw = 0.75;
    let orbitPitch = 0.26;
    let orbitDist = 72;
    let dragging = false;
    let lastPX = 0;
    let lastPY = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (screenRef.current !== 'replay' || replayCursorRef.current.cameraMode !== 'orbit') return;
      dragging = true;
      lastPX = e.clientX;
      lastPY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastPX;
      const dy = e.clientY - lastPY;
      lastPX = e.clientX;
      lastPY = e.clientY;
      orbitYaw -= dx * 0.007;
      orbitPitch = Math.max(0.06, Math.min(1.25, orbitPitch + dy * 0.006));
    };
    const onPointerUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      if (screenRef.current !== 'replay' || replayCursorRef.current.cameraMode !== 'orbit') return;
      orbitDist = Math.max(26, Math.min(280, orbitDist + e.deltaY * 0.09));
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: true });

    // ResizeObserver for clean mobile & desktop responsive scaling
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // WebGL context loss guard
    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Main loop state
    let frameId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let accumulator = 0;
    let titleTime = 0;
    let lastRecordedTime = -1;
    let prevGearCmd = false;
    let prevChuteCmd = false;
    let prevMainGround = false;
    let flightDoneEmitted = false;
    let trauma = 0;
    let lastReplayUiUpdate = 0;
    let lastCueAlt = 99999;
    let liveChuteJettisonTime: number | null = null;
    let replayJettisonTime: number | null = null;
    let prevReplayCamMode: ReplayCameraMode | null = null;
    let prevLiveCamMode: 'cockpit' | 'chase' | null = null;
    let lastLoopScreen: AppScreen | null = null;
    let lastBuiltReplayFrames: ReplayFrame[] | null = null;

    // Seed initial time-of-day / weather / autostart mode from URL query string before frame 0 renders
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tParam = params.get('time');
      if (tParam === 'day' || tParam === 'dusk' || tParam === 'night' || tParam === 'dawn') {
        timeOfDayRef.current = tParam;
      }
      const wParam = params.get('weather');
      if (wParam === 'fair' || wParam === 'crosswind' || wParam === 'lowCeiling' || wParam === 'storm') {
        weatherRef.current = { ...WEATHER_PRESETS[wParam].config };
      }
      const rainParam = params.get('rain');
      if (rainParam !== null && Number.isFinite(Number(rainParam))) {
        weatherRef.current = {
          ...weatherRef.current,
          preset: 'custom',
          precipitation: Math.max(0, Math.min(100, Number(rainParam))),
        };
      }
      const surfParam = params.get('surface');
      if (surfParam === 'dry' || surfParam === 'damp' || surfParam === 'wet' || surfParam === 'standing') {
        weatherRef.current = {
          ...weatherRef.current,
          preset: 'custom',
          runwayCondition: surfParam,
        };
      }
      if (params.get('autostart') === '1') {
        screenRef.current = 'playing';
        startPointRef.current = params.get('start') === 'hac' ? 'hac' : 'final';
      }
    }

    // Initialize simulation weather, time-of-day lighting & state
    let currentShadowOpacityScale = 1.0;
    const applyLightingAndWeather = () => {
      const ls = world.updateWeather(weatherRef.current, scene, timeOfDayRef.current);
      sunLight.color.setHex(ls.keyLightColorHex);
      sunLight.intensity = ls.keyLightIntensity;
      sunLight.position.set(ls.keyLightPos.x, ls.keyLightPos.y, ls.keyLightPos.z);
      hemiLight.color.setHex(ls.hemiSkyHex);
      hemiLight.groundColor.setHex(ls.hemiGroundHex);
      hemiLight.intensity = ls.hemiIntensity;
      rimLight.color.setHex(ls.rimColorHex);
      rimLight.intensity = ls.rimIntensity;
      renderer.toneMappingExposure = ls.toneMappingExposure;
      scene.environmentIntensity = ls.envIntensity;
      currentShadowOpacityScale = ls.contactShadowOpacity / 0.45;
    };

    const rebuildWorldIfNeeded = () => {
      if (!worldDirtyRef.current && siteIdRef.current === activeWorldSiteId) return;
      worldDirtyRef.current = false;
      const nextSiteId = siteIdRef.current;
      if (nextSiteId === activeWorldSiteId) return;
      scene.remove(world.group);
      let nextWorld = worldCache.get(nextSiteId);
      if (!nextWorld) {
        nextWorld = createSiteWorld(nextSiteId, anisotropy, isSoftwareGl);
        worldCache.set(nextSiteId, nextWorld);
      }
      world = nextWorld;
      activeWorldSiteId = nextSiteId;
      scene.add(world.group);
      smokeMat.color.setHex(getLandingSite(activeWorldSiteId).dustTintHex);
      canvas.dataset.siteId = activeWorldSiteId;
      applyLightingAndWeather();
    };

    refreshLightingRef.current = () => {
      if (disposed) return;
      const nextSiteId = siteIdRef.current;
      // Only perform synchronous world swap inside React's commit phase if the site is already cached;
      // otherwise let the browser paint the clicked button first and build on the next tick frame.
      if (nextSiteId !== activeWorldSiteId && !worldCache.has(nextSiteId)) {
        weatherDirtyRef.current = true;
        return;
      }
      rebuildWorldIfNeeded();
      applyLightingAndWeather();
      world.updateAtmosphere(titleTime, camera.position);
      if (screenRef.current === 'title' || screenRef.current === 'results') {
        shuttle.setNightLighting(world.getGroundLightIntensity(), shuttleStateRef.current.gearExtension, titleTime);
      }
      renderer.render(scene, camera);
      weatherDirtyRef.current = false;
    };

    applyLightingAndWeather();
    weatherDirtyRef.current = false;
    shuttleStateRef.current = createInitialShuttleState(startPointRef.current, weatherRef.current, activeWorldSiteId);

    function resetFlightRun() {
      const fresh = createInitialShuttleState(startPointRef.current, weatherRef.current, activeWorldSiteId);
      shuttleStateRef.current = fresh;
      replayFramesRef.current = [snapshotReplayFrame(fresh)];
      lastRecordedTime = 0;
      prevGearCmd = false;
      prevChuteCmd = false;
      prevMainGround = false;
      flightDoneEmitted = false;
      trauma = 0;
      lastCueAlt = 99999;
      liveChuteJettisonTime = null;
      accumulator = 0;
      chuteShadow.visible = false;
      for (const p of smokeParticles) p.active = false;
      applyLightingAndWeather();
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function interpolateReplayFrame(frames: ReplayFrame[], t: number): ReplayFrame {
      if (frames.length === 0) return snapshotReplayFrame(shuttleStateRef.current);
      if (t <= frames[0].t) return frames[0];
      if (t >= frames[frames.length - 1].t) return frames[frames.length - 1];

      let lo = 0;
      let hi = frames.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (frames[mid].t <= t) lo = mid;
        else hi = mid;
      }
      const a = frames[lo];
      const b = frames[hi];
      const alpha = (t - a.t) / Math.max(1e-5, b.t - a.t);
      const lerp = (u: number, v: number) => u + (v - u) * alpha;
      // Shortest angle lerp for yaw & roll
      const lerpAngle = (u: number, v: number) => {
        let d = v - u;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        return u + d * alpha;
      };

      return {
        ...a,
        t,
        x: lerp(a.x, b.x),
        y: lerp(a.y, b.y),
        z: lerp(a.z, b.z),
        pitch: lerp(a.pitch, b.pitch),
        yaw: lerpAngle(a.yaw, b.yaw),
        roll: lerpAngle(a.roll, b.roll),
        keas: lerp(a.keas, b.keas),
        altFt: lerp(a.altFt, b.altFt),
        sinkRateFps: lerp(a.sinkRateFps, b.sinkRateFps),
        gLoad: lerp(a.gLoad, b.gLoad),
        speedbrake: lerp(a.speedbrake, b.speedbrake),
        gearExtension: lerp(a.gearExtension, b.gearExtension),
        chuteState: a.chuteState >= 1.95 ? 2 : b.chuteState >= 1.95 ? a.chuteState : lerp(a.chuteState, b.chuteState),
        elevonDeflection: lerp(a.elevonDeflection, b.elevonDeflection),
        aileronDeflection: lerp(a.aileronDeflection, b.aileronDeflection),
        rudderDeflection: lerp(a.rudderDeflection, b.rudderDeflection),
        distanceToThresholdFt: lerp(a.distanceToThresholdFt, b.distanceToThresholdFt),
        crossTrackErrorFt: lerp(a.crossTrackErrorFt, b.crossTrackErrorFt),
        guidanceRollCmdDeg: lerp(a.guidanceRollCmdDeg, b.guidanceRollCmdDeg),
        guidancePitchCmdDeg: lerp(a.guidancePitchCmdDeg, b.guidancePitchCmdDeg),
        guidanceCrossTrackDeg: lerp(a.guidanceCrossTrackDeg ?? 0, b.guidanceCrossTrackDeg ?? 0),
        guidanceGlideslopeDeg: lerp(a.guidanceGlideslopeDeg ?? 0, b.guidanceGlideslopeDeg ?? 0),
        flightPathAngleDeg: lerp(a.flightPathAngleDeg, b.flightPathAngleDeg),
        aoaDeg: lerp(a.aoaDeg, b.aoaDeg),
        sideslipDeg: lerp(a.sideslipDeg ?? 0, b.sideslipDeg ?? 0),
        groundSpeedKt: lerp(a.groundSpeedKt, b.groundSpeedKt),
      };
    }

    function applyCockpitCamera(x: number, y: number, z: number, pitch: number, yaw: number, roll: number, shake: number) {
      _euler.set(pitch, yaw, -roll, 'YXZ');
      // Pilot eye inside forward flight deck (~10.2m forward of CG, +2.3m above CG)
      _camOffset.set(0, 2.35, -10.3).applyEuler(_euler);
      camera.position.set(x + _camOffset.x, Math.max(2.2, y + _camOffset.y), z + _camOffset.z);

      camera.quaternion.setFromEuler(_euler);
      if (shake > 0.001) {
        camera.rotateX((Math.random() - 0.5) * shake * 0.04);
        camera.rotateZ((Math.random() - 0.5) * shake * 0.05);
      }
    }

    function updateChuteGroundShadow(
      orbX: number,
      orbY: number,
      orbZ: number,
      pitch: number,
      yaw: number,
      roll: number
    ) {
      const pose = shuttle.chuteHandle.getLastPose();
      if (!pose.visible || !pose.canopyVisible || pose.canopyOpacity <= 0.02) {
        chuteShadow.visible = false;
        return;
      }
      const localOff = shuttle.chuteHandle.getCanopyLocalOffset();
      _euler.set(pitch, yaw, -roll, 'YXZ');
      // Housing anchor is (0, 2.52, 13.75) in Shuttle local space
      _camOffset.set(localOff.x, 2.52 + localOff.y, 13.75 + localOff.z).applyEuler(_euler);
      const wy = orbY + _camOffset.y;
      if (wy > 65 || wy < -2) {
        chuteShadow.visible = false;
        return;
      }
      chuteShadow.visible = true;
      chuteShadow.position.set(orbX + _camOffset.x, 0.23, orbZ + _camOffset.z);
      const radiusScale = Math.max(0.25, pose.canopyRadiusScale);
      chuteShadow.scale.set(radiusScale, 1, radiusScale * 1.12);
      const altFade = Math.max(0, 1 - Math.max(0, wy - 2) / 60);
      chuteShadowMat.opacity = 0.44 * currentShadowOpacityScale * altFade * pose.canopyOpacity;
    }

    function syncChuteDataset(gearExtensionOverride?: number) {
      const pose = shuttle.chuteHandle.getLastPose();
      if (canvas.dataset.chuteStage !== pose.stage) {
        canvas.dataset.chuteStage = pose.stage;
      }
      const gearStage =
        gearExtensionOverride !== undefined
          ? (gearExtensionOverride <= 0.005
              ? 'stowed'
              : gearExtensionOverride >= 0.995
                ? 'locked'
                : gearExtensionOverride < 0.24
                  ? 'doors_opening'
                  : gearExtensionOverride < 0.78
                    ? 'extending'
                    : 'locking')
          : shuttle.getLastGearPose().stage;
      if (canvas.dataset.gearStage !== gearStage) {
        canvas.dataset.gearStage = gearStage;
      }
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const rawDt = (now - lastNow) / 1000;
      lastNow = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      audio.setMuted(mutedRef.current);

      rebuildWorldIfNeeded();
      if (weatherDirtyRef.current) {
        applyLightingAndWeather();
        weatherDirtyRef.current = false;
      }

      const activeSite = getLandingSite(activeWorldSiteId);
      const activeScreen = screenRef.current;
      const groundLightAmt = world.getGroundLightIntensity();
      let landingBeamFactor = 0;

      if (resetRequestedRef.current) {
        resetRequestedRef.current = false;
        resetFlightRun();
      }
      world.hacGroup.visible =
        activeScreen === 'title' ||
        (showHacRef.current && (activeScreen === 'playing' || activeScreen === 'paused' || activeScreen === 'replay'));

      if (activeScreen === 'title') {
        replayGroup.visible = false;
        shuttle.group.visible = true;
        audio.updateFlightAudio(false, 0, 0, false, 0);

        // Scenic Live World Camera Tour: Space Shuttle gliding gracefully on final approach
        titleTime += dt;
        const loopT = (titleTime * 0.045) % 1;
        const sz = 2150 - loopT * 2650;
        const sy = Math.max(18, 690 * Math.pow(1 - loopT, 1.35));
        const pitch = -0.14 + loopT * 0.28;
        const roll = Math.sin(titleTime * 0.4) * 0.06;

        shuttle.group.position.set(0, sy, sz);
        _euler.set(pitch, 0, -roll, 'YXZ');
        shuttle.group.quaternion.setFromEuler(_euler);
        const gearExt = loopT > 0.65 ? Math.min(1, (loopT - 0.65) * 4) : 0;
        shuttle.updateArticulation({
          speedbrake: 0.45,
          elevon: 0.1,
          aileron: roll * 2,
          rudder: 0,
          gearExtension: gearExt,
          chuteState: 0,
          time: titleTime,
        });
        shuttle.setNightLighting(groundLightAmt, gearExt, titleTime);
        landingBeamFactor = gearExt > 0.3 ? groundLightAmt : 0;

        contactShadow.visible = sy < 140;
        contactShadow.position.set(0, 0.24, sz);
        contactShadow.scale.setScalar(0.8 + (sy / 140) * 0.8);
        shadowMat.opacity = Math.max(0, 0.42 * currentShadowOpacityScale * (1 - sy / 140));
        chuteShadow.visible = false;

        // Hero 3/4 trailing camera showing the delta wing silhouette, Runway 15 & Florida coast
        const camAngle = -0.52 + Math.sin(titleTime * 0.18) * 0.28;
        camera.position.set(
          Math.sin(camAngle) * 58,
          sy + 14 + Math.cos(titleTime * 0.22) * 4,
          sz + Math.cos(camAngle) * 56
        );
        camera.lookAt(0, sy - 2, sz - 24);

        world.updateClouds(titleTime, 8, 4, camera.position, weatherRef.current.cloudCover);
        world.updateWater(titleTime);
        world.updateAtmosphere(titleTime, camera.position);
        const titlePapi = world.updatePapi(0, sy, sz);
        if (canvas.dataset.papi !== titlePapi) canvas.dataset.papi = titlePapi;
        const titleBallBar = world.updateBallBar(0, sy, sz);
        if (canvas.dataset.ballBar !== titleBallBar) canvas.dataset.ballBar = titleBallBar;
        rainSystem.update({
          dt,
          time: titleTime,
          cameraPos: camera.position,
          precipitationPct: weatherRef.current.precipitation ?? 0,
          windXMs: Math.sin((weatherRef.current.windDirectionDeg - activeSite.headingDeg) * (Math.PI / 180)) * -weatherRef.current.windSpeedKt * 0.514,
          windZMs: Math.cos((weatherRef.current.windDirectionDeg - activeSite.headingDeg) * (Math.PI / 180)) * weatherRef.current.windSpeedKt * 0.514,
          airSpeedXMs: 0,
          airSpeedYMs: -18,
          airSpeedZMs: -55,
          daylightFactor: Math.max(0.15, 1 - groundLightAmt * 0.72),
        });
        // Update landing beam transform from title orbiter
        _camOffset.set(0, -1.6, -10.5).applyEuler(_euler);
        landingSpot.position.set(0 + _camOffset.x, sy + _camOffset.y, sz + _camOffset.z);
        _lookAtPos.set(0, -5, -135).applyEuler(_euler);
        landingSpot.target.position.set(0 + _lookAtPos.x, Math.max(0, sy + _lookAtPos.y), sz + _lookAtPos.z);
        landingSpot.intensity = landingBeamFactor * 260;
      } else if (activeScreen === 'playing') {
        replayGroup.visible = false;
        const isChaseCam = flightCameraModeRef.current === 'chase';
        shuttle.group.visible = isChaseCam;
        contactShadow.visible = isChaseCam;

        const st = shuttleStateRef.current;
        accumulator += dt;
        while (accumulator >= PHYSICS_STEP) {
          stepShuttlePhysics(st, inputRef.current, weatherRef.current, PHYSICS_STEP);
          accumulator -= PHYSICS_STEP;

          // Record replay frame at ~16 Hz
          if (st.time - lastRecordedTime >= 0.06 || st.mainGearOnGround !== prevMainGround || st.phase === 'STOPPED' || st.crashed) {
            replayFramesRef.current.push(snapshotReplayFrame(st));
            lastRecordedTime = st.time;
          }

          // Sound effects & smoke edge triggers
          if (st.gearDownCommand && !prevGearCmd) {
            audio.playGearDeploy();
            prevGearCmd = true;
          }
          if (st.chuteDeployedCommand && !prevChuteCmd) {
            audio.playChuteDeploy();
            prevChuteCmd = true;
          }
          if (st.chuteState >= 1.95 && liveChuteJettisonTime === null) {
            liveChuteJettisonTime = st.time;
          }
          if (st.mainGearOnGround && !prevMainGround) {
            prevMainGround = true;
            const sink = st.touchdown?.verticalSpeedFps ?? 0;
            audio.playTouchdown(sink, st.crashed);
            trauma = st.crashed ? 1.0 : Math.min(0.65, 0.15 + sink / 15);
            spawnSmoke(st.x - 3.5, 0, st.z + 6, 12, 5);
            spawnSmoke(st.x + 3.5, 0, st.z + 6, 12, 5);
          }

          // Subtle altitude callout pips (1000, 500, 100 ft)
          const altFt = (st.y - GEAR_HEIGHT_M) * M_TO_FT;
          if (!st.mainGearOnGround) {
            if (lastCueAlt > 1000 && altFt <= 1000) audio.playCueTone(660, 0.09);
            if (lastCueAlt > 500 && altFt <= 500) audio.playCueTone(780, 0.09);
            if (lastCueAlt > 100 && altFt <= 100) audio.playCueTone(980, 0.11);
            lastCueAlt = altFt;
          }
        }

        // Decay camera trauma shake
        trauma = Math.max(0, trauma - dt * 1.8);
        const stallBuffet =
          !st.mainGearOnGround && st.aoaDeg > 18
            ? Math.min(0.18, ((st.aoaDeg - 18) / 14) * 0.14) * Math.min(1, st.keas / 180)
            : 0;
        const shakeVal =
          trauma * trauma +
          stallBuffet +
          st.speedbrake * 0.04 * (st.keas / 300) +
          (st.mainGearOnGround && st.groundSpeedKt > 20 ? 0.045 : 0);

        const crosswindRatio = Math.max(-1, Math.min(1, st.windXMs / 14));
        const liveJettisonElapsed =
          st.chuteState >= 1.95 && liveChuteJettisonTime !== null
            ? Math.max(0, st.time - liveChuteJettisonTime)
            : 0;

        const renderY = computeOrbiterRenderY({
          physicsY: st.y,
          pitch: st.pitch,
          roll: st.roll,
          gearExtension: st.gearExtension,
          mainGearOnGround: st.mainGearOnGround,
        });

        if (isChaseCam) {
          shuttle.group.position.set(st.x, renderY, st.z);
          _euler.set(st.pitch, st.yaw, -st.roll, 'YXZ');
          shuttle.group.quaternion.setFromEuler(_euler);
          shuttle.updateArticulation({
            speedbrake: st.speedbrake,
            elevon: st.elevonDeflection,
            aileron: st.aileronDeflection,
            rudder: st.rudderDeflection,
            gearExtension: st.gearExtension,
            chuteState: st.chuteState,
            time: st.time,
            groundSpeedKt: st.groundSpeedKt,
            crosswindRatio,
            jettisonElapsed: liveJettisonElapsed,
          });
          shuttle.setNightLighting(groundLightAmt, st.gearExtension, st.time);
          const altFtPlay = Math.max(0, (st.y - GEAR_HEIGHT_M) * M_TO_FT);
          contactShadow.visible = altFtPlay < 350;
          contactShadow.position.set(st.x, 0.24, st.z);
          shadowMat.opacity = Math.max(0, 0.45 * currentShadowOpacityScale * (1 - altFtPlay / 350));
          updateChuteGroundShadow(st.x, renderY, st.z, st.pitch, st.yaw, st.roll);
          syncChuteDataset();

          // Frame Orbiter + full deployed drag chute cleanly behind tail
          const hasChute = st.chuteState > 0.02 && st.chuteState <= 1.05;
          const backDist = hasChute ? 68 : 50;
          const sideOff = hasChute ? 28 : 8;
          _euler.set(0, st.yaw, 0, 'YXZ');
          _camOffset.set(sideOff, hasChute ? 12.5 : 13, backDist).applyEuler(_euler);
          _targetPos.set(st.x + _camOffset.x, Math.max(5.5, renderY + _camOffset.y), st.z + _camOffset.z);
          if (lastLoopScreen !== 'playing' || prevLiveCamMode !== 'chase') {
            camera.position.copy(_targetPos);
          } else {
            camera.position.lerp(_targetPos, 1 - Math.exp(-8 * dt));
          }
          prevLiveCamMode = 'chase';
          _lookAtPos.set(st.x, renderY + (hasChute ? 2.8 : 1.5), st.z + (hasChute ? 17 : -8));
          camera.lookAt(_lookAtPos);
        } else {
          prevLiveCamMode = 'cockpit';
          // Keep chute state updated silently so dataset stays accurate
          shuttle.chuteHandle.update({
            chuteState: st.chuteState,
            time: st.time,
            groundSpeedKt: st.groundSpeedKt,
            crosswindRatio,
            jettisonElapsed: liveJettisonElapsed,
          });
          chuteShadow.visible = false;
          syncChuteDataset(st.gearExtension);
          applyCockpitCamera(st.x, renderY, st.z, st.pitch, st.yaw, st.roll, shakeVal);
        }
        world.updateClouds(st.time, st.windXMs, st.windZMs, camera.position, weatherRef.current.cloudCover);
        world.updateWater(st.time);
        world.updateAtmosphere(st.time, camera.position);
        const playPapi = world.updatePapi(camera.position.x, camera.position.y, camera.position.z);
        if (canvas.dataset.papi !== playPapi) canvas.dataset.papi = playPapi;
        const playBallBar = world.updateBallBar(camera.position.x, camera.position.y, camera.position.z);
        if (canvas.dataset.ballBar !== playBallBar) canvas.dataset.ballBar = playBallBar;

        // Wet runway spray plumes kicked up behind landing gear during rollout
        if (st.mainGearOnGround && st.groundSpeedKt > 22) {
          const wetFriction = computeRunwayFriction(
            weatherRef.current.runwayCondition ?? 'dry',
            st.groundSpeedKt,
            st.onRunway,
            activeSite.surfaceKind
          );
          if (wetFriction.sprayIntensity > 0.08 && Math.random() < wetFriction.sprayIntensity * 0.72) {
            spawnSmoke(st.x - 4.2, 0.2, st.z + 7.5, 1, 2.2);
            spawnSmoke(st.x + 4.2, 0.2, st.z + 7.5, 1, 2.2);
          }
        }

        rainSystem.update({
          dt,
          time: st.time,
          cameraPos: camera.position,
          precipitationPct: weatherRef.current.precipitation ?? 0,
          windXMs: st.windXMs,
          windZMs: st.windZMs,
          airSpeedXMs: st.vx,
          airSpeedYMs: st.vy,
          airSpeedZMs: st.vz,
          daylightFactor: Math.max(0.15, 1 - groundLightAmt * 0.72),
        });
        // Active nose landing light beam during night approach & rollout
        _euler.set(st.pitch, st.yaw, -st.roll, 'YXZ');
        _camOffset.set(0, -1.5, -10.5).applyEuler(_euler);
        landingSpot.position.set(st.x + _camOffset.x, Math.max(1.2, renderY + _camOffset.y), st.z + _camOffset.z);
        _lookAtPos.set(0, -5.5, -140).applyEuler(_euler);
        landingSpot.target.position.set(st.x + _lookAtPos.x, Math.max(0, renderY + _lookAtPos.y), st.z + _lookAtPos.z);
        landingSpot.intensity = st.gearExtension > 0.35 ? groundLightAmt * 320 : 0;
        audio.updateFlightAudio(
          true,
          st.keas,
          st.speedbrake,
          st.mainGearOnGround,
          inputRef.current.brakes,
          (weatherRef.current.precipitation ?? 0) / 100
        );

        onHudTickRef.current({
          screen: activeScreen,
          pitchDeg: (st.pitch * 180) / Math.PI,
          rollDeg: (st.roll * 180) / Math.PI,
          yawDeg: (st.yaw * 180) / Math.PI,
          headingDeg: st.headingDeg,
          keas: st.keas,
          groundSpeedKt: st.groundSpeedKt,
          mach: st.mach,
          altFt: Math.max(0, (st.y - GEAR_HEIGHT_M) * M_TO_FT),
          sinkRateFps: st.sinkRateFps,
          gLoad: st.gLoad,
          aoaDeg: st.aoaDeg,
          sideslipDeg: st.sideslipDeg,
          flightPathAngleDeg: st.flightPathAngleDeg,
          distanceToThresholdFt: st.distanceToThresholdM * M_TO_FT,
          crossTrackErrorFt: st.crossTrackErrorM * M_TO_FT,
          speedbrake: st.speedbrake,
          gearExtension: st.gearExtension,
          chuteState: st.chuteState,
          windSpeedKt: st.windSpeedKt,
          windDirDeg: st.windDirDeg,
          guidanceRollCmdDeg: st.guidanceRollCmdDeg,
          guidancePitchCmdDeg: st.guidancePitchCmdDeg,
          guidanceCrossTrackDeg: st.guidanceCrossTrackDeg,
          guidanceGlideslopeDeg: st.guidanceGlideslopeDeg,
          phase: st.phase,
          calloutText: st.calloutText,
          mainGearOnGround: st.mainGearOnGround,
          noseGearOnGround: st.noseGearOnGround,
          brakesActive: inputRef.current.brakes > 0.1,
          runwayCondition: weatherRef.current.runwayCondition ?? 'dry',
          hydroplaning: Boolean(st.hydroplaning),
          siteId: activeSite.id,
          runwayDesignator: activeSite.runwayDesignator,
          headingRefDeg: activeSite.headingDeg,
          elevationFt: activeSite.elevationFt,
          tasKt: st.tasKt,
          altMslFt: st.altMslFt,
        });

        // Finish flight on wheel stop or crash
        if ((st.phase === 'STOPPED' || st.crashed) && !flightDoneEmitted) {
          flightDoneEmitted = true;
          audio.updateFlightAudio(false, 0, 0, false, 0);
          onFlightCompleteRef.current({ ...st }, [...replayFramesRef.current]);
        }
      } else if (activeScreen === 'paused' || activeScreen === 'results') {
        audio.updateFlightAudio(false, 0, 0, false, 0);
        const st = shuttleStateRef.current;
        const pauseRenderY = computeOrbiterRenderY({
          physicsY: st.y,
          pitch: st.pitch,
          roll: st.roll,
          gearExtension: st.gearExtension,
          mainGearOnGround: st.mainGearOnGround,
        });
        if (activeScreen === 'results') {
          shuttle.group.visible = true;
          shuttle.group.position.set(st.x, pauseRenderY, st.z);
          _euler.set(st.pitch, st.yaw, -st.roll, 'YXZ');
          shuttle.group.quaternion.setFromEuler(_euler);
          const resJettisonElapsed =
            st.chuteState >= 1.95 && liveChuteJettisonTime !== null
              ? Math.max(0, st.time + titleTime - liveChuteJettisonTime)
              : 0;
          shuttle.updateArticulation({
            speedbrake: st.speedbrake,
            elevon: 0,
            aileron: 0,
            rudder: 0,
            gearExtension: st.gearExtension,
            chuteState: st.chuteState,
            time: st.time + titleTime * 2,
            groundSpeedKt: st.groundSpeedKt,
            crosswindRatio: Math.max(-1, Math.min(1, st.windXMs / 14)),
            jettisonElapsed: resJettisonElapsed,
          });
          shuttle.setNightLighting(groundLightAmt, st.gearExtension, st.time + titleTime);
          contactShadow.visible = true;
          contactShadow.position.set(st.x, 0.24, st.z);
          shadowMat.opacity = 0.45 * currentShadowOpacityScale;
          updateChuteGroundShadow(st.x, pauseRenderY, st.z, st.pitch, st.yaw, st.roll);
          syncChuteDataset();
          // Slow celebratory orbit around parked Orbiter
          titleTime += dt * 0.25;
          camera.position.set(
            st.x + Math.cos(titleTime) * 48,
            pauseRenderY + 14,
            st.z + Math.sin(titleTime) * 48
          );
          camera.lookAt(st.x, pauseRenderY + 1, st.z);
          world.updateWater(st.time + titleTime);
          world.updateAtmosphere(st.time + titleTime, camera.position);
          rainSystem.update({
            dt,
            time: st.time + titleTime,
            cameraPos: camera.position,
            precipitationPct: weatherRef.current.precipitation ?? 0,
            windXMs: st.windXMs,
            windZMs: st.windZMs,
            airSpeedXMs: 0,
            airSpeedYMs: 0,
            airSpeedZMs: 0,
            daylightFactor: Math.max(0.15, 1 - groundLightAmt * 0.72),
          });
          const resPapi = world.updatePapi(st.x, pauseRenderY, st.z);
          if (canvas.dataset.papi !== resPapi) canvas.dataset.papi = resPapi;
          const resBallBar = world.updateBallBar(st.x, pauseRenderY, st.z);
          if (canvas.dataset.ballBar !== resBallBar) canvas.dataset.ballBar = resBallBar;
          landingSpot.intensity = st.gearExtension > 0.35 ? groundLightAmt * 220 : 0;
        } else {
          // Paused keeps frozen cockpit view
          applyCockpitCamera(st.x, pauseRenderY, st.z, st.pitch, st.yaw, st.roll, 0);
          world.updateAtmosphere(st.time, camera.position);
          const pausePapi = world.updatePapi(camera.position.x, camera.position.y, camera.position.z);
          if (canvas.dataset.papi !== pausePapi) canvas.dataset.papi = pausePapi;
          const pauseBallBar = world.updateBallBar(camera.position.x, camera.position.y, camera.position.z);
          if (canvas.dataset.ballBar !== pauseBallBar) canvas.dataset.ballBar = pauseBallBar;
        }
      } else if (activeScreen === 'replay') {
        audio.updateFlightAudio(false, 0, 0, false, 0);
        const justEnteredReplay = lastLoopScreen !== 'replay';
        lastLoopScreen = activeScreen;
        if (replayPathDirtyRef.current || lastBuiltReplayFrames !== replayFramesRef.current) {
          rebuildReplayPath();
          lastBuiltReplayFrames = replayFramesRef.current;
          replayPathDirtyRef.current = false;
        }
        replayGroup.visible = true;

        const frames = replayFramesRef.current;
        const cur = replayCursorRef.current;
        const maxT = frames.length > 0 ? frames[frames.length - 1].t : 0;

        if (cur.playing && maxT > 0) {
          cur.time += dt * cur.speed;
          if (cur.time >= maxT) {
            cur.time = maxT;
            cur.playing = false;
          }
        }

        const f = interpolateReplayFrame(frames, cur.time);

        const replayJettisonElapsed =
          f.chuteState >= 1.95 && replayJettisonTime !== null
            ? Math.max(0, cur.time - replayJettisonTime)
            : 0;
        const replayCrosswindRatio = Math.sin(((f.windDirDeg - activeSite.headingDeg) * Math.PI) / 180) * -(f.windSpeedKt / 26);

        const replayRenderY = computeOrbiterRenderY({
          physicsY: f.y,
          pitch: f.pitch,
          roll: f.roll,
          gearExtension: f.gearExtension,
          mainGearOnGround: f.mainGearOnGround,
        });

        shuttle.group.position.set(f.x, replayRenderY, f.z);
        _euler.set(f.pitch, f.yaw, -f.roll, 'YXZ');
        shuttle.group.quaternion.setFromEuler(_euler);
        shuttle.updateArticulation({
          speedbrake: f.speedbrake,
          elevon: f.elevonDeflection,
          aileron: f.aileronDeflection,
          rudder: f.rudderDeflection,
          gearExtension: f.gearExtension,
          chuteState: f.chuteState,
          time: cur.time,
          groundSpeedKt: f.groundSpeedKt,
          crosswindRatio: replayCrosswindRatio,
          jettisonElapsed: replayJettisonElapsed,
        });
        shuttle.setNightLighting(groundLightAmt, f.gearExtension, cur.time);

        const isCockpit = cur.cameraMode === 'cockpit';
        shuttle.group.visible = !isCockpit;
        contactShadow.visible = !isCockpit && f.altFt < 350;
        contactShadow.position.set(f.x, 0.24, f.z);
        shadowMat.opacity = Math.max(0, 0.45 * currentShadowOpacityScale * (1 - f.altFt / 350));
        if (!isCockpit) {
          updateChuteGroundShadow(f.x, replayRenderY, f.z, f.pitch, f.yaw, f.roll);
        } else {
          chuteShadow.visible = false;
        }
        syncChuteDataset();

        // Update smoke / wet spray puffs if playing through touchdown & rollout
        if (f.mainGearOnGround && f.groundSpeedKt > 30 && cur.playing) {
          const isWetReplay = (weatherRef.current.runwayCondition ?? 'dry') !== 'dry';
          const chance = isWetReplay ? 0.65 : 0.3;
          if (Math.random() < chance) {
            spawnSmoke(f.x - 3.8, 0.15, f.z + 6.5, 1, 2.2);
            spawnSmoke(f.x + 3.8, 0.15, f.z + 6.5, 1, 2.2);
          }
        }

        // Camera selection across 5 3D analysis views
        const hasReplayChute = f.chuteState > 0.02 && (f.chuteState <= 1.05 || replayJettisonElapsed < 8);
        const snapReplayCam = justEnteredReplay || prevReplayCamMode !== cur.cameraMode;
        prevReplayCamMode = cur.cameraMode;
        if (cur.cameraMode === 'cockpit') {
          applyCockpitCamera(f.x, replayRenderY, f.z, f.pitch, f.yaw, f.roll, 0);
        } else if (cur.cameraMode === 'tower') {
          camera.position.copy(world.towerCamPos);
          camera.lookAt(f.x, replayRenderY + 1, f.z);
        } else if (cur.cameraMode === 'side') {
          const td = shuttleStateRef.current.touchdown;
          const airborneGearView = !f.mainGearOnGround && f.altFt > 120 && !hasReplayChute;
          if (airborneGearView) {
            // Low three-quarter side pass clearly reveals bi-parting belly doors, struts, oleos, and full Orbiter
            camera.position.set(f.x + 34, Math.max(8, replayRenderY - 3.8), f.z + 2.0);
            camera.lookAt(f.x, replayRenderY - 1.2, f.z - 0.8);
          } else {
            const sideZ = hasReplayChute ? f.z + 18 : td ? td.z : -610;
            camera.position.set(hasReplayChute ? 62 : 165, hasReplayChute ? 8.5 : 16, hasReplayChute ? sideZ : sideZ + 35);
            camera.lookAt(f.x, replayRenderY + (hasReplayChute ? 2.5 : 1.5), f.z + (hasReplayChute ? 18 : 0));
          }
        } else if (cur.cameraMode === 'orbit') {
          const targetZ = f.z + (hasReplayChute ? 16 : 0);
          _targetPos.set(
            f.x + Math.sin(orbitYaw) * Math.cos(orbitPitch) * orbitDist,
            Math.max(4, replayRenderY + Math.sin(orbitPitch) * orbitDist),
            targetZ + Math.cos(orbitYaw) * Math.cos(orbitPitch) * orbitDist
          );
          camera.position.copy(_targetPos);
          camera.lookAt(f.x, replayRenderY + 1.5, targetZ);
        } else {
          // Hero rear three-quarter chase view frames Orbiter + 40-ft ring-sail canopy + pilot chute cleanly
          _euler.set(0, f.yaw, 0, 'YXZ');
          _camOffset.set(hasReplayChute ? 28 : 0, hasReplayChute ? 12.5 : 13, hasReplayChute ? 68 : 52).applyEuler(_euler);
          _targetPos.set(f.x + _camOffset.x, Math.max(5.5, replayRenderY + _camOffset.y), f.z + _camOffset.z);
          if (snapReplayCam) {
            camera.position.copy(_targetPos);
          } else {
            camera.position.lerp(_targetPos, 1 - Math.exp(-8 * dt));
          }
          _lookAtPos.set(f.x, replayRenderY + (hasReplayChute ? 2.8 : 1.5), f.z + (hasReplayChute ? 17 : -8));
          camera.lookAt(_lookAtPos);
        }

        world.updateClouds(cur.time, 8, 4, camera.position, weatherRef.current.cloudCover);
        world.updateWater(cur.time);
        world.updateAtmosphere(cur.time, camera.position);
        rainSystem.update({
          dt,
          time: cur.time,
          cameraPos: camera.position,
          precipitationPct: weatherRef.current.precipitation ?? 0,
          windXMs: 0,
          windZMs: 0,
          airSpeedXMs: 0,
          airSpeedYMs: -12,
          airSpeedZMs: -f.groundSpeedKt * 0.45,
          daylightFactor: Math.max(0.15, 1 - groundLightAmt * 0.72),
        });
        const replayPapi = isCockpit
          ? world.updatePapi(camera.position.x, camera.position.y, camera.position.z)
          : world.updatePapi(f.x, replayRenderY, f.z);
        if (canvas.dataset.papi !== replayPapi) canvas.dataset.papi = replayPapi;
        const replayBallBar = isCockpit
          ? world.updateBallBar(camera.position.x, camera.position.y, camera.position.z)
          : world.updateBallBar(f.x, replayRenderY, f.z);
        if (canvas.dataset.ballBar !== replayBallBar) canvas.dataset.ballBar = replayBallBar;
        _euler.set(f.pitch, f.yaw, -f.roll, 'YXZ');
        _camOffset.set(0, -1.5, -10.5).applyEuler(_euler);
        landingSpot.position.set(f.x + _camOffset.x, Math.max(1.2, replayRenderY + _camOffset.y), f.z + _camOffset.z);
        _lookAtPos.set(0, -5.5, -140).applyEuler(_euler);
        landingSpot.target.position.set(f.x + _lookAtPos.x, Math.max(0, replayRenderY + _lookAtPos.y), f.z + _lookAtPos.z);
        landingSpot.intensity = f.gearExtension > 0.35 ? groundLightAmt * 320 : 0;

        onHudTickRef.current({
          screen: 'replay',
          pitchDeg: (f.pitch * 180) / Math.PI,
          rollDeg: (f.roll * 180) / Math.PI,
          yawDeg: (f.yaw * 180) / Math.PI,
          headingDeg: f.headingDeg,
          keas: f.keas,
          groundSpeedKt: f.groundSpeedKt,
          mach: f.keas / 661,
          altFt: f.altFt,
          sinkRateFps: f.sinkRateFps,
          gLoad: f.gLoad,
          aoaDeg: f.aoaDeg,
          sideslipDeg: f.sideslipDeg ?? 0,
          flightPathAngleDeg: f.flightPathAngleDeg,
          distanceToThresholdFt: f.distanceToThresholdFt,
          crossTrackErrorFt: f.crossTrackErrorFt,
          speedbrake: f.speedbrake,
          gearExtension: f.gearExtension,
          chuteState: f.chuteState,
          windSpeedKt: f.windSpeedKt,
          windDirDeg: f.windDirDeg,
          guidanceRollCmdDeg: f.guidanceRollCmdDeg,
          guidancePitchCmdDeg: f.guidancePitchCmdDeg,
          guidanceCrossTrackDeg: f.guidanceCrossTrackDeg ?? 0,
          guidanceGlideslopeDeg: f.guidanceGlideslopeDeg ?? 0,
          phase: f.phase,
          calloutText: f.calloutText,
          mainGearOnGround: f.mainGearOnGround,
          noseGearOnGround: f.noseGearOnGround,
          brakesActive: false,
          runwayCondition: weatherRef.current.runwayCondition ?? 'dry',
          hydroplaning: false,
          siteId: activeSite.id,
          runwayDesignator: activeSite.runwayDesignator,
          headingRefDeg: activeSite.headingDeg,
          elevationFt: activeSite.elevationFt,
          tasKt: f.tasKt,
          altMslFt: f.altMslFt,
        });

        if (now - lastReplayUiUpdate > 80) {
          lastReplayUiUpdate = now;
          onReplayTimeTickRef.current(cur.time, f);
        }
      }
      lastLoopScreen = activeScreen;

      // Advance pooled smoke ring buffer
      for (let i = 0; i < SMOKE_COUNT; i++) {
        const p = smokeParticles[i];
        if (!p.active) {
          _dummy.position.set(0, -500, 0);
          _dummy.scale.setScalar(0.01);
          _dummy.updateMatrix();
          smokeInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.age += dt;
        if (p.age >= p.maxAge) {
          p.active = false;
          _dummy.position.set(0, -500, 0);
          _dummy.scale.setScalar(0.01);
          _dummy.updateMatrix();
          smokeInst.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const life = p.age / p.maxAge;
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.lookAt(camera.position);
        _dummy.scale.setScalar(p.scale * (0.7 + life * 1.9));
        _dummy.updateMatrix();
        smokeInst.setMatrixAt(i, _dummy.matrix);
      }
      smokeInst.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      refreshLightingRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      if (replayRibbon) {
        replayRibbon.geometry.dispose();
        (replayRibbon.material as THREE.Material).dispose();
      }
      tdMarkerGeo.dispose();
      tdMarkerMat.dispose();
      tdRingGeo.dispose();
      shadowTex.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      chuteShadowGeo.dispose();
      chuteShadowMat.dispose();
      smokeTex.dispose();
      smokeGeo.dispose();
      smokeMat.dispose();
      for (const cachedWorld of worldCache.values()) {
        cachedWorld.dispose();
      }
      worldCache.clear();
      rainSystem.dispose();
      shuttle.dispose();
      audio.dispose();
      onAudioRef?.(null);
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={mountRef} className="w-full h-full touch-none" />;
}
