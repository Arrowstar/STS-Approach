import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MENU_TABS,
  formatMissionSummary,
  getWeatherLabel,
  nextMenuTabForKey,
} from './menuTabs';
import { WEATHER_PRESETS } from './types';

test('MENU_TABS exposes flight, weather, and controls in order', () => {
  assert.deepEqual(
    MENU_TABS.map((t) => t.id),
    ['flight', 'weather', 'controls']
  );
});

test('nextMenuTabForKey wraps cleanly for arrows, Home, and End', () => {
  assert.equal(nextMenuTabForKey('flight', 'ArrowRight'), 'weather');
  assert.equal(nextMenuTabForKey('controls', 'ArrowRight'), 'flight');
  assert.equal(nextMenuTabForKey('flight', 'ArrowLeft'), 'controls');
  assert.equal(nextMenuTabForKey('weather', 'ArrowLeft'), 'flight');
  assert.equal(nextMenuTabForKey('weather', 'Home'), 'flight');
  assert.equal(nextMenuTabForKey('flight', 'End'), 'controls');
  assert.equal(nextMenuTabForKey('flight', 'Enter'), null);
});

test('getWeatherLabel resolves preset and custom labels', () => {
  assert.equal(getWeatherLabel(WEATHER_PRESETS.fair.config), 'KSC Fair');
  assert.equal(getWeatherLabel(WEATHER_PRESETS.storm.config), 'Storm Front');
  assert.equal(
    getWeatherLabel({ ...WEATHER_PRESETS.fair.config, preset: 'custom' }),
    'Custom'
  );
});

test('formatMissionSummary builds compact single-line summary', () => {
  assert.equal(
    formatMissionSummary('final', 'day', WEATHER_PRESETS.fair.config),
    'Final · Day · KSC Fair · Dry'
  );
  assert.equal(
    formatMissionSummary('hac', 'night', {
      ...WEATHER_PRESETS.storm.config,
      preset: 'custom',
      runwayCondition: 'standing',
    }),
    'HAC · Night · Custom · Puddles'
  );
});
