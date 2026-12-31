import { describe, expect, it } from 'vitest';
import { soundLevel, trackUsable } from './mediaChecks';

describe('device checks', () => {
  it('measures amplitude across the complete sample window', () => {
    expect(soundLevel(new Uint8Array())).toBe(0);
    expect(soundLevel(new Uint8Array([128, 128]))).toBe(0);
    expect(soundLevel(new Uint8Array([192, 64, 192, 64]))).toBeCloseTo(0.5);
    expect(soundLevel(new Uint8Array([128, 128, 192, 64]))).toBeCloseTo(Math.sqrt(0.125));
  });

  it('rejects missing, muted, disabled and ended tracks', () => {
    const live = {readyState: 'live', enabled: true, muted: false} as MediaStreamTrack;
    expect(trackUsable(live)).toBe(true);
    expect(trackUsable()).toBe(false);
    for (const state of [{muted: true}, {enabled: false}, {readyState: 'ended'}]) {
      expect(trackUsable({...live, ...state} as MediaStreamTrack)).toBe(false);
    }
  });
});
