import { useEffect, useRef } from 'react';

const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'scroll', 'touchstart'];

const forceLogout = () => {
  try {
    Object.keys(localStorage).filter(k => k.startsWith('sgx_')).forEach(k => localStorage.removeItem(k));
  } catch { /* ignore */ }
  window.location.href = '/login';
};

// Logs the user out after IDLE_TIMEOUT_MS of no mouse/keyboard/scroll/touch
// activity — independent of the JWT's own 12h server-side expiry.
export function useIdleLogout(isLoggedIn) {
  const timerRef = useRef(null);

  useEffect(() => {
    if (!isLoggedIn) return;

    const resetTimer = () => {
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(forceLogout, IDLE_TIMEOUT_MS);
    };

    resetTimer();
    ACTIVITY_EVENTS.forEach(evt => window.addEventListener(evt, resetTimer, { passive: true }));
    return () => {
      clearTimeout(timerRef.current);
      ACTIVITY_EVENTS.forEach(evt => window.removeEventListener(evt, resetTimer));
    };
  }, [isLoggedIn]);
}
