import test from 'node:test';
import assert from 'node:assert/strict';
import { ShuttleAudioEngine } from './audioEngine';

function createFakeAudioContextClass() {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  let instances = 0;

  class FakeAudioParam {
    value = 0;
    setTargetAtTime(...args: unknown[]) {
      calls.push({ method: 'setTargetAtTime', args });
    }
    setValueAtTime(...args: unknown[]) {
      calls.push({ method: 'setValueAtTime', args });
    }
    exponentialRampToValueAtTime(...args: unknown[]) {
      calls.push({ method: 'exponentialRampToValueAtTime', args });
    }
  }

  class FakeNode {
    connect() {
      return this;
    }
    start(...args: unknown[]) {
      calls.push({ method: 'start', args });
    }
    stop(...args: unknown[]) {
      calls.push({ method: 'stop', args });
    }
  }

  class FakeGain extends FakeNode {
    gain = new FakeAudioParam();
  }
  class FakeFilter extends FakeNode {
    type = 'lowpass';
    frequency = new FakeAudioParam();
    Q = new FakeAudioParam();
  }
  class FakeOsc extends FakeNode {
    type = 'sine';
    frequency = new FakeAudioParam();
  }
  class FakeBufferSource extends FakeNode {
    buffer: unknown = null;
    loop = false;
  }

  class FakeAudioContext {
    sampleRate = 44100;
    currentTime = 1.5;
    state: 'running' | 'suspended' = 'suspended';
    destination = new FakeNode();
    constructor() {
      instances += 1;
    }
    createGain() {
      return new FakeGain();
    }
    createBiquadFilter() {
      return new FakeFilter();
    }
    createOscillator() {
      return new FakeOsc();
    }
    createBuffer(_ch: number, len: number) {
      const data = new Float32Array(len);
      return { getChannelData: () => data };
    }
    createBufferSource() {
      return new FakeBufferSource();
    }
    resume() {
      this.state = 'running';
      calls.push({ method: 'resume', args: [] });
      return Promise.resolve();
    }
    close() {
      calls.push({ method: 'close', args: [] });
      return Promise.resolve();
    }
  }

  return {
    FakeAudioContext,
    calls,
    getInstances: () => instances,
  };
}

test('ShuttleAudioEngine is a safe no-op without window or AudioContext', () => {
  const engine = new ShuttleAudioEngine();
  engine.unlock();
  engine.updateFlightAudio(true, 220, 0.5, false, 0);
  engine.playGearDeploy();
  engine.playChuteDeploy();
  engine.playTouchdown(4, false);
  engine.playCueTone();
  engine.setMuted(true);
  assert.equal(engine.isMuted(), true);
  engine.dispose();
});

test('ShuttleAudioEngine unlocks idempotently, schedules flight audio/effects, respects mute, and disposes', () => {
  const fake = createFakeAudioContextClass();
  const original = (globalThis as { window?: unknown }).window;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: { AudioContext: fake.FakeAudioContext },
  });

  try {
    const engine = new ShuttleAudioEngine();
    engine.unlock();
    assert.equal(fake.getInstances(), 1);

    // Calling unlock again resumes suspended context without creating a second one
    engine.unlock();
    assert.equal(fake.getInstances(), 1);
    assert.ok(fake.calls.some((c) => c.method === 'resume'));

    engine.updateFlightAudio(true, 240, 0.5, false, 0, 0);
    const activeTargetCalls = fake.calls.filter((c) => c.method === 'setTargetAtTime');
    assert.equal(activeTargetCalls.length, 6);
    assert.equal(activeTargetCalls[4].args[0], 0); // dry rainGain target

    // Ground rollout path uses rumble with brakes and active rain patter
    fake.calls.length = 0;
    engine.updateFlightAudio(true, 160, 1, true, 1, 0.85);
    const wetRolloutTargets = fake.calls.filter((c) => c.method === 'setTargetAtTime');
    assert.equal(wetRolloutTargets.length, 6);
    assert.ok((wetRolloutTargets[4].args[0] as number) > 0.1); // active rainGain target

    // One-shot cues start oscillators
    fake.calls.length = 0;
    engine.playGearDeploy();
    engine.playChuteDeploy();
    engine.playTouchdown(5, false);
    engine.playTouchdown(16, true);
    engine.playCueTone(880, 0.1);
    assert.equal(fake.calls.filter((c) => c.method === 'start').length, 6); // gear + chute + thump+chirp + crash thump + cue

    // Muting silences one-shot cues and zeros continuous audio targets
    engine.setMuted(true);
    assert.equal(engine.isMuted(), true);
    fake.calls.length = 0;
    engine.playGearDeploy();
    engine.playChuteDeploy();
    engine.playTouchdown(4, false);
    engine.playCueTone();
    assert.equal(fake.calls.filter((c) => c.method === 'start').length, 0);
    engine.updateFlightAudio(true, 240, 0.5, false, 0);
    const mutedTargets = fake.calls.filter((c) => c.method === 'setTargetAtTime');
    assert.ok(mutedTargets.every((c) => c.args[0] === 0));

    engine.dispose();
    assert.ok(fake.calls.some((c) => c.method === 'close'));
  } finally {
    if (original === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: original,
      });
    }
  }
});
