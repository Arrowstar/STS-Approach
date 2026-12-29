import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SITE_ID,
  LANDING_SITES,
  LANDING_SITE_LIST,
  getLandingSite,
  parseSiteIdParam,
} from './sites';
import {
  MS_TO_KT,
  M_TO_FT,
  RHO_0,
  airDensityAtAltitude,
  computeWindVector,
  createInitialShuttleState,
  isWithinRunwaySurface,
  keasToTas,
  stepShuttlePhysics,
} from './shuttlePhysics';
import { computeRunwayFriction } from './weatherEffects';
import { evaluateLandingScore } from './scoring';
import { formatMissionSummary } from './menuTabs';
import { WEATHER_PRESETS, type ControlInput } from './types';

test('site registry defines all 5 sites with consistent elevations and headings', () => {
  assert.equal(LANDING_SITE_LIST.length, 5);
  assert.equal(DEFAULT_SITE_ID, 'ksc15');
  assert.equal(LANDING_SITES.ksc15.headingDeg, 150);
  assert.equal(LANDING_SITES.ksc33.headingDeg, 330);
  assert.equal(LANDING_SITES.edw22.headingDeg, 220);
  assert.equal(LANDING_SITES.edw17.headingDeg, 170);
  assert.equal(LANDING_SITES.wssh23.headingDeg, 230);

  // Elevations ascend from sea level -> Mojave -> Tularosa Basin
  assert.ok(LANDING_SITES.ksc15.elevationM < 10);
  assert.ok(LANDING_SITES.edw22.elevationM > 650);
  assert.ok(LANDING_SITES.wssh23.elevationM > 1100);
});

test('parseSiteIdParam handles canonical ids and aliases', () => {
  assert.equal(parseSiteIdParam('ksc33'), 'ksc33');
  assert.equal(parseSiteIdParam('33'), 'ksc33');
  assert.equal(parseSiteIdParam('EDW22'), 'edw22');
  assert.equal(parseSiteIdParam('edwards'), 'edw22');
  assert.equal(parseSiteIdParam('lakebed'), 'edw17');
  assert.equal(parseSiteIdParam('wssh'), 'wssh23');
  assert.equal(parseSiteIdParam('northrup'), 'wssh23');
  assert.equal(parseSiteIdParam('unknown-site'), null);
  assert.equal(getLandingSite(undefined).id, 'ksc15');
});

test('higher elevation sites reduce air density and raise true airspeed', () => {
  const rhoKsc = airDensityAtAltitude(LANDING_SITES.ksc15.elevationM);
  const rhoEdw = airDensityAtAltitude(LANDING_SITES.edw22.elevationM);
  const rhoWssh = airDensityAtAltitude(LANDING_SITES.wssh23.elevationM);

  assert.ok(rhoKsc > rhoEdw && rhoEdw > rhoWssh, 'Air density should decrease with elevation');
  assert.ok(Math.abs(rhoKsc / RHO_0 - 1) < 0.01);
  assert.ok(rhoWssh / RHO_0 < 0.9, 'White Sands should have noticeably thinner air');

  const tasKsc = keasToTas(195, LANDING_SITES.ksc15.elevationM) * MS_TO_KT;
  const tasEdw = keasToTas(195, LANDING_SITES.edw22.elevationM) * MS_TO_KT;
  const tasWssh = keasToTas(195, LANDING_SITES.wssh23.elevationM) * MS_TO_KT;

  assert.ok(tasEdw > tasKsc + 5, `EDW TAS (${tasEdw}) should exceed KSC (${tasKsc})`);
  assert.ok(tasWssh > tasEdw + 3, `WSSH TAS (${tasWssh}) should exceed EDW (${tasEdw})`);
});

test('initial state aligns heading, elevation, TAS, and wind relative to active runway', () => {
  const ksc33 = createInitialShuttleState('final', WEATHER_PRESETS.fair.config, 'ksc33');
  assert.equal(ksc33.siteId, 'ksc33');
  assert.equal(ksc33.headingDeg, 330);
  assert.equal(ksc33.elevationM, LANDING_SITES.ksc33.elevationM);

  const wssh = createInitialShuttleState('final', WEATHER_PRESETS.fair.config, 'wssh23');
  assert.equal(wssh.siteId, 'wssh23');
  assert.equal(wssh.headingDeg, 230);
  assert.ok((wssh.tasKt ?? 0) > wssh.keas + 10, 'Initial WSSH TAS must exceed KEAS');
  assert.ok((wssh.altMslFt ?? 0) > 10000, 'Initial WSSH MSL altitude includes field elevation');

  const wind330 = {
    ...WEATHER_PRESETS.fair.config,
    windDirectionDeg: 330,
    windSpeedKt: 20,
    gustIntensityKt: 0,
  };
  // Direct headwind on Runway 33 (wind from 330°) gives +Z wind (opposing forward travel along -Z)
  const hw = computeWindVector(wind330, 300, 0, 330);
  assert.ok(Math.abs(hw.wx) < 0.2);
  assert.ok(hw.wz > 8, 'Headwind from 330° should blow toward +Z on Runway 33');

  // Same 330° wind is a tailwind on Runway 15
  const tw = computeWindVector(wind330, 300, 0, 150);
  assert.ok(tw.wz < -8, 'Wind from 330° should blow toward -Z (tailwind) on Runway 15');
});

test('isWithinRunwaySurface respects wider lakebed strip and extended overruns', () => {
  assert.equal(isWithinRunwaySurface(55, -500, 'ksc15'), false);
  assert.equal(isWithinRunwaySurface(55, -500, 'edw17'), true);
  assert.equal(isWithinRunwaySurface(0, -5200, 'ksc15'), false);
  assert.equal(isWithinRunwaySurface(0, -5200, 'edw17'), true);
  assert.equal(isWithinRunwaySurface(0, -5200, 'wssh23'), true);
});

test('runway surface friction distinguishes concrete, lakebed, and gypsum', () => {
  const concrete = computeRunwayFriction('dry', 120, true, 'concrete');
  const lakebed = computeRunwayFriction('dry', 120, true, 'lakebed');
  const gypsum = computeRunwayFriction('dry', 120, true, 'gypsum');
  assert.ok(concrete.brakeMuMax > lakebed.brakeMuMax, 'Dry lakebed should have less braking grip than concrete');
  assert.ok(concrete.brakeMuMax > gypsum.brakeMuMax, 'Gypsum should have less braking grip than concrete');
  assert.ok(lakebed.rollingMu > concrete.rollingMu, 'Dry lakebed should have slightly higher rolling resistance');
  assert.ok(gypsum.rollingMu > lakebed.rollingMu, 'Gypsum should have slightly higher rolling resistance than clay');
});

test('rollout stopping distance at White Sands exceeds KSC at identical KEAS', () => {
  const calm = { ...WEATHER_PRESETS.fair.config, windSpeedKt: 0, gustIntensityKt: 0 };
  const input: ControlInput = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    speedbrake: 0.6,
    gearDown: true,
    chuteDeployed: false,
    brakes: 0.85,
  };

  function runRollout(siteId: 'ksc15' | 'wssh23'): number {
    const st = createInitialShuttleState('final', calm, siteId);
    const initialKeas = 185;
    const tasMs = keasToTas(initialKeas, st.elevationM ?? 0);
    st.phase = 'ROLLOUT';
    st.x = 0;
    st.y = 3.5;
    st.z = -610;
    st.vx = 0;
    st.vy = 0;
    st.vz = -tasMs;
    st.pitch = 0;
    st.roll = 0;
    st.yaw = 0;
    st.keas = initialKeas;
    st.mainGearOnGround = true;
    st.noseGearOnGround = true;
    st.gearDownCommand = true;
    st.gearExtension = 1;
    st.touchdown = {
      time: 0,
      z: -610,
      x: 0,
      verticalSpeedFps: 3.0,
      airspeedKeas: initialKeas,
      pitchDeg: 8.5,
      rollDeg: 0,
      headingErrorDeg: 0,
      gearDown: true,
      onRunway: true,
      siteId,
      elevationM: st.elevationM,
      tasKt: tasMs * MS_TO_KT,
    };
    for (let i = 0; i < 60 * 90; i++) {
      stepShuttlePhysics(st, input, calm, 1 / 60);
      if (st.phase === 'STOPPED' || st.crashed) break;
    }
    return Math.abs(st.z - -610) * M_TO_FT;
  }

  const distKsc = runRollout('ksc15');
  const distWssh = runRollout('wssh23');
  assert.ok(
    distWssh > distKsc * 1.15,
    `Expected WSSH rollout (${Math.round(distWssh)} ft) to be noticeably longer than KSC (${Math.round(distKsc)} ft)`
  );
});

test('scoring and mission summary propagate site metadata', () => {
  const st = createInitialShuttleState('final', WEATHER_PRESETS.fair.config, 'wssh23');
  st.phase = 'STOPPED';
  st.z = -2400;
  st.touchdown = {
    time: 40,
    z: -620,
    x: 2,
    verticalSpeedFps: 3.1,
    airspeedKeas: 192,
    pitchDeg: 8.5,
    rollDeg: 0.4,
    headingErrorDeg: 0.5,
    gearDown: true,
    onRunway: true,
    siteId: 'wssh23',
    elevationM: LANDING_SITES.wssh23.elevationM,
    tasKt: 205,
  };
  const score = evaluateLandingScore(st);
  assert.equal(score.siteId, 'wssh23');
  assert.equal(score.siteLabel, LANDING_SITES.wssh23.fullLabel);
  assert.equal(score.elevationFt, LANDING_SITES.wssh23.elevationFt);

  const summaryDefault = formatMissionSummary('final', 'day', WEATHER_PRESETS.fair.config);
  assert.ok(!summaryDefault.startsWith('KSC 15'), 'Default summary stays unchanged for backwards compatibility');
  const summaryWithSite = formatMissionSummary('final', 'day', WEATHER_PRESETS.fair.config, 'wssh23');
  assert.ok(summaryWithSite.startsWith('WSSH 23 · '));
});
