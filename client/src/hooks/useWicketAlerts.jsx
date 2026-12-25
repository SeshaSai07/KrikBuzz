import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'krikbuzz_wicket_alerts_enabled';
const TOAST_TTL_MS = 5500;

function readPreference() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writePreference(enabled) {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Low-risk Day 5 polish: toggleable wicket alerts (in-app toast + optional browser Notification).
 * Strictly tracks alerted `seq` values and ignores replayed/bootstrap deliveries so alerts NEVER duplicate.
 */
export function useWicketAlerts(matchId, balls = [], isLoadingHistory = true) {
  const [enabled, setEnabled] = useState(() => readPreference());
  const [toast, setToast] = useState(null);
  const [permissionState, setPermissionState] = useState(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return window.Notification.permission;
    }
    return 'unsupported';
  });

  const alertedSeqsRef = useRef(new Set());
  const primedMatchRef = useRef(null);
  const toastTimerRef = useRef(null);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const toggleAlerts = useCallback(async () => {
    const next = !enabled;
    setEnabled(next);
    writePreference(next);

    if (next && typeof window !== 'undefined' && 'Notification' in window) {
      if (window.Notification.permission === 'default') {
        try {
          const result = await window.Notification.requestPermission();
          setPermissionState(result);
        } catch {
          // In-app toast still works even when browser permission throws
        }
      } else {
        setPermissionState(window.Notification.permission);
      }
    }
  }, [enabled]);

  // Reset baseline on match switch so historical wickets are never alerted.
  useEffect(() => {
    alertedSeqsRef.current = new Set();
    primedMatchRef.current = null;
    dismissToast();
  }, [matchId, dismissToast]);

  useEffect(() => {
    if (!Array.isArray(balls) || isLoadingHistory) return;

    // On first non-loading tick for a match, seed all existing seqs as already seen.
    if (primedMatchRef.current !== matchId) {
      for (const b of balls) {
        if (Number.isInteger(b?.seq)) alertedSeqsRef.current.add(b.seq);
      }
      primedMatchRef.current = matchId;
      return;
    }

    const latest = balls[balls.length - 1];
    if (!latest || !Number.isInteger(latest.seq)) return;

    // Always mark new balls as seen even if alerts are currently disabled.
    const isNewLiveWicket =
      latest.isWicket &&
      !latest.isReplay &&
      !alertedSeqsRef.current.has(latest.seq);

    for (const b of balls) {
      if (Number.isInteger(b?.seq)) alertedSeqsRef.current.add(b.seq);
    }

    if (!isNewLiveWicket || !enabled) return;

    const overLabel =
      latest.ballInOver != null ? `${latest.over}.${latest.ballInOver}` : `Over ${latest.over}`;
    const title = `WICKET! ${latest.batsman || 'Batter'} (${latest.wicketType || 'out'})`;
    const body = `${latest.bowler ? `b ${latest.bowler} · ` : ''}${overLabel}`;

    setToast({ id: `wkt-${latest.seq}`, seq: latest.seq, title, body });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), TOAST_TTL_MS);

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted' &&
      document.visibilityState === 'hidden'
    ) {
      try {
        new window.Notification(title, { body, tag: `krikbuzz-wkt-${matchId}-${latest.seq}` });
      } catch {
        // Ignore browser notification errors
      }
    }
  }, [balls, enabled, isLoadingHistory, matchId]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  return { enabled, toast, permissionState, toggleAlerts, dismissToast };
}
