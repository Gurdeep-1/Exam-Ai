import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchExamFocus } from './examFocus';

describe('exam focus monitoring', () => {
  const report = vi.fn();
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: true }));
    report.mockClear();
    stop = watchExamFocus(report);
  });

  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('ignores reload events and resumes monitoring after a cached page returns', () => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('beforeunload'));
    vi.advanceTimersByTime(1000);
    window.dispatchEvent(new Event('pagehide'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('blur'));
    vi.runAllTimers();
    expect(report).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('pageshow'));
    document.dispatchEvent(new Event('visibilitychange'));
    vi.runAllTimers();
    expect(report).toHaveBeenCalledWith('Tab switch / backgrounded');
  });

  it('cancels a pending switch on pagehide even without beforeunload', () => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    vi.runAllTimers();
    expect(report).not.toHaveBeenCalled();
  });

  it('counts a quick switch once even when both signals fire', () => {
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    vi.runAllTimers();
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('removes listeners and pending reports when the exam ends', () => {
    window.dispatchEvent(new Event('blur'));
    stop();
    vi.runAllTimers();
    window.dispatchEvent(new Event('blur'));
    vi.runAllTimers();
    expect(report).not.toHaveBeenCalled();
  });
});
