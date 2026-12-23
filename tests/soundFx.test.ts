import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeEffectiveGain,
  getAudioHapticSettings,
  resetAudioHapticSettings,
  scaleHapticPattern,
  subscribeAudioHapticSettings,
  triggerHaptic,
  updateAudioHapticSettings,
} from '../src/lib/soundFx.ts';

test('audio volume channels clamp values, scale gain per channel, notify subscribers, and mute cleanly', () => {
  resetAudioHapticSettings();
  const observed: number[] = [];
  const unsub = subscribeAudioHapticSettings((s) => observed.push(s.masterVolume));

  try {
    const updated = updateAudioHapticSettings({
      masterVolume: 1.8, // should clamp to 1
      effectsVolume: 0.5,
      timerVolume: 0.25,
      notificationsVolume: -0.4, // should clamp to 0
      muted: false,
    });

    assert.equal(updated.masterVolume, 1);
    assert.equal(updated.effectsVolume, 0.5);
    assert.equal(updated.timerVolume, 0.25);
    assert.equal(updated.notificationsVolume, 0);
    assert.deepEqual(observed, [1]);

    assert.ok(Math.abs(computeEffectiveGain(0.1, 'effects', updated) - 0.05) < 1e-6);
    assert.ok(Math.abs(computeEffectiveGain(0.1, 'timer', updated) - 0.025) < 1e-6);
    assert.equal(computeEffectiveGain(0.1, 'notifications', updated), 0);

    const mutedState = updateAudioHapticSettings({ muted: true });
    assert.equal(computeEffectiveGain(0.1, 'effects', mutedState), 0);
    assert.equal(computeEffectiveGain(0.1, 'timer', mutedState), 0);
  } finally {
    unsub();
    resetAudioHapticSettings();
  }
});

test('Vibration API triggers scaled haptic patterns on critical cues and fails safely when disabled or unsupported', () => {
  resetAudioHapticSettings();
  const nav = globalThis.navigator as { vibrate?: (pattern: number | number[]) => boolean };
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis.navigator, 'vibrate');

  try {
    // Mock navigator.vibrate
    const calls: Array<number | number[]> = [];
    Object.defineProperty(nav, 'vibrate', {
      configurable: true,
      writable: true,
      value: (pattern: number | number[]) => {
        calls.push(pattern);
        return true;
      },
    });

    updateAudioHapticSettings({ hapticsEnabled: true, hapticIntensity: 'subtle' });
    assert.equal(triggerHaptic('stop_critical'), true);
    assert.deepEqual(calls.at(-1), scaleHapticPattern('stop_critical', 'subtle'));

    updateAudioHapticSettings({ hapticIntensity: 'strong' });
    assert.equal(triggerHaptic('elimination_warning'), true);
    assert.deepEqual(calls.at(-1), scaleHapticPattern('elimination_warning', 'strong'));
    assert.ok((calls.at(-1) as number[])[0] > scaleHapticPattern('elimination_warning', 'balanced')[0]);

    // Disabled haptics must not invoke navigator.vibrate
    const countBefore = calls.length;
    updateAudioHapticSettings({ hapticsEnabled: false });
    assert.equal(triggerHaptic('victory'), false);
    assert.equal(calls.length, countBefore);
    assert.equal(getAudioHapticSettings().hapticsEnabled, false);

    // Throwing vibrate implementation must not crash gameplay
    updateAudioHapticSettings({ hapticsEnabled: true });
    Object.defineProperty(nav, 'vibrate', {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error('Blocked by browser gesture policy');
      },
    });
    assert.equal(triggerHaptic('tap'), false);
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(nav, 'vibrate', originalDescriptor);
    } else {
      delete nav.vibrate;
    }
    resetAudioHapticSettings();
  }
});

test('Ultra Audio Engine manages musicEnabled, sfxEnabled, musicVolume, and reducedMotion channels independently', () => {
  resetAudioHapticSettings();
  try {
    const s1 = updateAudioHapticSettings({
      masterVolume: 0.8,
      musicVolume: 0.5,
      effectsVolume: 0.5,
      musicEnabled: true,
      sfxEnabled: true,
      reducedMotion: true,
      muted: false,
    });
    assert.equal(s1.reducedMotion, true);
    assert.ok(Math.abs(computeEffectiveGain(0.2, 'music', s1) - 0.08) < 1e-6);
    assert.ok(Math.abs(computeEffectiveGain(0.2, 'effects', s1) - 0.08) < 1e-6);

    const noMusic = updateAudioHapticSettings({ musicEnabled: false });
    assert.equal(computeEffectiveGain(0.2, 'music', noMusic), 0);
    assert.ok(computeEffectiveGain(0.2, 'effects', noMusic) > 0);

    const noSfx = updateAudioHapticSettings({ sfxEnabled: false });
    assert.equal(computeEffectiveGain(0.2, 'effects', noSfx), 0);
    assert.equal(computeEffectiveGain(0.2, 'timer', noSfx), 0);
    assert.equal(computeEffectiveGain(0.2, 'notifications', noSfx), 0);
  } finally {
    resetAudioHapticSettings();
  }
});

