import { describe, expect, it } from 'vitest';
import { headDirection } from './headDirection';

describe('head direction estimate', () => {
  it('recognizes a centered nose even when the eye line is tilted', () => {
    expect(
      headDirection([
        [10, 10],
        [30, 10],
        [20, 24],
      ]),
    ).toBe('centered');
    expect(
      headDirection([
        [10, 10],
        [30, 30],
        [10, 30],
      ]),
    ).toBe('centered');
  });
  it('detects large sideways shifts in either direction', () => {
    for (const x of [9, 31])
      expect(
        headDirection([
          [10, 10],
          [30, 10],
          [x, 24],
        ]),
      ).toBe('turned');
  });
  it('ignores missing or unusable landmarks', () => {
    expect(headDirection()).toBe('unavailable');
    expect(
      headDirection([
        [1, 2],
        [1, 2],
        [3, 4],
      ]),
    ).toBe('unavailable');
    expect(
      headDirection([
        [1, 2],
        [30, 2],
        [NaN, 4],
      ]),
    ).toBe('unavailable');
  });
});
