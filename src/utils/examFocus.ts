// Reload can blur the window before pagehide and hide the document after it.
export function watchExamFocus(onSwitch: (reason: string) => void) {
  let leaving = false;
  let pending: ReturnType<typeof setTimeout> | undefined;

  function cancelPending() {
    clearTimeout(pending);
    pending = undefined;
  }

  function schedule(reason: string) {
    if (leaving || pending !== undefined) return;
    pending = setTimeout(() => {
      pending = undefined;
      onSwitch(reason);
    }, 250);
  }

  function onPageHide() {
    leaving = true;
    cancelPending();
  }

  function onPageShow() {
    leaving = false;
  }

  function onVisibilityChange() {
    if (document.hidden) schedule('Tab switch / backgrounded');
  }

  function onBlur() {
    schedule('Window lost focus');
  }

  window.addEventListener('beforeunload', cancelPending);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);

  return () => {
    cancelPending();
    window.removeEventListener('beforeunload', cancelPending);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
