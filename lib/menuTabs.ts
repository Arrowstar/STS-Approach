import {
  TIME_OF_DAY_OPTIONS,
  WEATHER_PRESETS,
  type SiteId,
  type StartPointId,
  type TimeOfDayId,
  type WeatherConfig,
} from './types';
import { getLandingSite } from './sites';
import { getRunwayConditionMeta } from './weatherEffects';

export type MenuTabId = 'flight' | 'weather' | 'controls';

export const MENU_TABS: ReadonlyArray<{ id: MenuTabId; label: string }> = [
  { id: 'flight', label: 'Flight' },
  { id: 'weather', label: 'Weather' },
  { id: 'controls', label: 'Controls' },
];

export const KEYBOARD_BINDINGS: ReadonlyArray<{ keys: string; action: string }> = [
  { keys: 'W / S', action: 'Pitch nose' },
  { keys: 'A / D', action: 'Roll bank' },
  { keys: 'Q / E', action: 'Rudder / NWS' },
  { keys: 'Z / X', action: 'Speedbrake' },
  { keys: 'G', action: 'Landing gear' },
  { keys: 'C', action: 'Drag chute' },
  { keys: 'B', action: 'Wheel brakes' },
  { keys: 'V', action: 'Camera view' },
  { keys: 'P / Esc', action: 'Pause flight' },
  { keys: 'M', action: 'Mute audio' },
];

export function nextMenuTabForKey(current: MenuTabId, key: string): MenuTabId | null {
  const index = MENU_TABS.findIndex((t) => t.id === current);
  if (index === -1) return null;

  switch (key) {
    case 'ArrowRight':
      return MENU_TABS[(index + 1) % MENU_TABS.length].id;
    case 'ArrowLeft':
      return MENU_TABS[(index - 1 + MENU_TABS.length) % MENU_TABS.length].id;
    case 'Home':
      return MENU_TABS[0].id;
    case 'End':
      return MENU_TABS[MENU_TABS.length - 1].id;
    default:
      return null;
  }
}

export function getWeatherLabel(weather: WeatherConfig): string {
  if (weather.preset === 'custom') return 'Custom';
  return WEATHER_PRESETS[weather.preset].label;
}

export function formatMissionSummary(
  startPoint: StartPointId,
  timeOfDay: TimeOfDayId,
  weather: WeatherConfig,
  siteId?: SiteId
): string {
  const startLabel = startPoint === 'hac' ? 'HAC' : 'Final';
  const timeLabel = TIME_OF_DAY_OPTIONS.find((opt) => opt.id === timeOfDay)?.label ?? 'Day';
  const isKsc = !siteId || siteId === 'ksc15' || siteId === 'ksc33';
  const weatherLabel =
    !isKsc && weather.preset === 'fair' ? 'Fair' : getWeatherLabel(weather);
  const surfaceLabel = getRunwayConditionMeta(weather.runwayCondition ?? 'dry').shortLabel;
  if (siteId) {
    return `${getLandingSite(siteId).shortCode} · ${startLabel} · ${timeLabel} · ${weatherLabel} · ${surfaceLabel}`;
  }
  return `${startLabel} · ${timeLabel} · ${weatherLabel} · ${surfaceLabel}`;
}
