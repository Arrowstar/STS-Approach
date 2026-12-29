import type * as THREE from 'three';
import type { SiteId, TimeOfDayId, WeatherConfig } from '../types';
import type { BallBarStatus } from './ballBarLogic';
import type { ComputedLightingState } from './lightingPresets';

export interface SiteWorldHandle {
  siteId?: SiteId;
  group: THREE.Group;
  towerCamPos: THREE.Vector3;
  hacGroup: THREE.Group;
  cloudMesh: THREE.InstancedMesh;
  cloudData: Array<{ baseX: number; baseY: number; baseZ: number; scale: number; phase: number }>;
  skyUniforms: {
    topColor: { value: THREE.Color };
    midColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
    horizonScatterColor: { value: THREE.Color };
    horizonScatterStrength: { value: number };
    sunDir: { value: THREE.Vector3 };
    sunColor: { value: THREE.Color };
    sunDiscScale: { value: number };
    sunGlowStrength: { value: number };
    moonDir: { value: THREE.Vector3 };
    moonIntensity: { value: number };
    cloudCover: { value: number };
    nightFactor: { value: number };
  };
  getGroundLightIntensity: () => number;
  updateWeather: (
    weather: WeatherConfig,
    scene: THREE.Scene,
    timeOfDay?: TimeOfDayId
  ) => ComputedLightingState;
  updateAtmosphere: (time: number, cameraPos: THREE.Vector3) => void;
  updatePapi: (viewerX: number, viewerY: number, viewerZ: number) => string;
  updateBallBar: (viewerX: number, viewerY: number, viewerZ: number) => BallBarStatus;
  updateClouds: (
    time: number,
    windX: number,
    windZ: number,
    cameraPos: THREE.Vector3,
    cover: number
  ) => void;
  updateWater: (time: number) => void;
  dispose: () => void;
}
