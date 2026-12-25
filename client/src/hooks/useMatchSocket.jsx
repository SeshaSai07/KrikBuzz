import { useCallback, useEffect, useRef, useState } from 'react';
import { api, buildWsUrl } from '../services/api.js';

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 10000];
const MAX_CHAT_MESSAGES = 120;
const MAX_CACHED_BALLS = 30;

function lastSeqStorageKey(matchId) {
  return `krikbuzz_lastSeq_${matchId || 'demo'}`;
}

function snapshotStorageKey(matchId) {
  return `krikbuzz_snapshot_${matchId || 'demo'}`;
}

function readStoredLastSeq(matchId) {
  try {
    const raw = window.localStorage.getItem(lastSeqStorageKey(matchId));
    const parsed = Number.parseInt(raw || '0', 10);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeStoredLastSeq(matchId, seq) {
  try {
    window.localStorage.setItem(lastSeqStorageKey(matchId), String(seq));
  } catch {
    // Ignore storage errors
  }
}

function readCachedSnapshot(matchId) {
  try {
    const raw = window.localStorage.getItem(snapshotStorageKey(matchId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.scoreboard && (!Array.isArray(parsed.balls) || parsed.balls.length === 0)) {
      return null;
    }
    return {
      matchId: parsed.matchId || matchId,
      scoreboard: parsed.scoreboard || null,
      balls: Array.isArray(parsed.balls) ? parsed.balls.slice(-MAX_CACHED_BALLS) : [],
      summaries: Array.isArray(parsed.summaries) ? parsed.summaries : [],
      lastSeq: Number.isInteger(parsed.lastSeq) && parsed.lastSeq >= 0 ? parsed.lastSeq : 0,
      updatedAt: parsed.updatedAt || '',
    };
  } catch {
    return null;
  }
}

function writeCachedSnapshot(matchId, snapshot) {
  try {
    if (!snapshot || (!snapshot.scoreboard && (!snapshot.balls || snapshot.balls.length === 0))) {
      return;
    }
    const payload = {
      matchId: matchId || 'demo',
      scoreboard: snapshot.scoreboard || null,
      balls: Array.isArray(snapshot.balls) ? snapshot.balls.slice(-MAX_CACHED_BALLS) : [],
      summaries: Array.isArray(snapshot.summaries) ? snapshot.summaries.slice(0, 4) : [],
      lastSeq: Number.isInteger(snapshot.lastSeq) && snapshot.lastSeq >= 0 ? snapshot.lastSeq : 0,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(snapshotStorageKey(matchId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota/private-mode errors
  }
}

function normalizeSummaryItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const text = String(raw.summary ?? '').trim();
  if (!text) return null;
  const innings = Number(raw.innings) === 2 ? 2 : 1;
  const highlights = Array.isArray(raw.highlights)
    ? raw.highlights.map((h) => String(h ?? '').trim()).filter(Boolean).slice(0, 3)
    : [];
  return {
    innings,
    summary: text,
    highlights,
    scoreSnapshot: raw.scoreSnapshot ? String(raw.scoreSnapshot) : '',
    createdAt: raw.createdAt || new Date().toISOString(),
    source: raw.source || 'grounded',
  };
}

function normalizeBallFrame(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const raw = msg.ball && typeof msg.ball === 'object' ? msg.ball : msg;
  const seq = Number(msg.seq ?? raw.seq);
  if (!Number.isInteger(seq) || seq < 1) return null;

  return {
    ...raw,
    seq,
    matchId: msg.matchId ?? raw.matchId,
    innings: raw.innings === 2 ? 2 : 1,
    over: Number(raw.over ?? 0),
    ballInOver: raw.ballInOver ?? null,
    isLegal: raw.isLegal !== false,
    runs: Number(raw.runs ?? 0),
    extras: Number(raw.extras ?? 0),
    totalRuns:
      typeof raw.totalRuns === 'number'
        ? raw.totalRuns
        : Number(raw.runs ?? 0) + Number(raw.extras ?? 0),
    isWicket: Boolean(raw.isWicket),
    wicketType: raw.wicketType ?? null,
    batsman: raw.batsman || '',
    bowler: raw.bowler || '',
    commentary: raw.commentary || '',
    timestamp: raw.timestamp || new Date().toISOString(),
    isReplay: Boolean(msg.isReplay),
  };
}

/**
 * Computes scoreboard snapshot directly from ordered deliveries so UI stays
 * accurate even when replaying REST frames that don't include a scoreboard object.
 */
export function computeClientScoreboard(balls, preferredInnings = null) {
  if (!Array.isArray(balls) || balls.length === 0) {
    return {
      innings: preferredInnings === 2 ? 2 : 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
      currentOver: 0,
      ballInOver: 0,
      lastSeq: 0,
    };
  }

  let cycleStart = 0;
  for (let i = 1; i < balls.length; i += 1) {
    const prevInnings = balls[i - 1]?.innings ?? 1;
    const currInnings = balls[i]?.innings ?? 1;
    if (prevInnings === 2 && currInnings === 1) {
      cycleStart = i;
    }
  }
  const activeBalls = cycleStart === 0 ? balls : balls.slice(cycleStart);
  const latestBall = activeBalls[activeBalls.length - 1];
  const targetInnings =
    preferredInnings === 1 || preferredInnings === 2
      ? preferredInnings
      : latestBall?.innings === 2
        ? 2
        : 1;

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let lastSeq = 0;

  for (const ball of activeBalls) {
    if ((ball.innings ?? 1) !== targetInnings) continue;
    const total =
      typeof ball.totalRuns === 'number'
        ? ball.totalRuns
        : Number(ball.runs ?? 0) + Number(ball.extras ?? 0);
    runs += Number.isFinite(total) ? total : 0;
    if (ball.isWicket) wickets += 1;
    if (ball.isLegal) legalBalls += 1;
    if (Number.isInteger(ball.seq) && ball.seq > lastSeq) lastSeq = ball.seq;
  }

  const cappedWickets = Math.min(10, wickets);
  const completedOvers = Math.floor(legalBalls / 6);
  const ballInOver = legalBalls % 6;
  const runRate = legalBalls === 0 ? 0 : Number(((runs * 6) / legalBalls).toFixed(2));

  return {
    innings: targetInnings,
    runs,
    wickets: cappedWickets,
    legalBalls,
    overs: `${completedOvers}.${ballInOver}`,
    runRate,
    currentOver: completedOvers,
    ballInOver,
    lastSeq,
  };
}

/**
 * Reconnect-safe live WebSocket hook for Krikbuzz Live.
 * - Tracks `lastSeqRef` + `seenSeqsRef` so replayed balls NEVER duplicate.
 * - Reconciles missed deliveries via REST `/api/matches/:id/balls?since=<seq>`.
 * - Reconnects with exponential backoff (1s -> 2s -> 4s -> 8s -> max 10s).
 * - Handles `ball`, `commentary`, `chat`, and `leaderboard` frames cleanly.
 */
export function useMatchSocket(matchId, initialScoreboard = null) {
  const [status, setStatus] = useState('connecting');
  const [balls, setBalls] = useState([]);
  const [scoreboard, setScoreboard] = useState(initialScoreboard);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [liveUpdates, setLiveUpdates] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [summariesLoading, setSummariesLoading] = useState(true);
  const [geminiConfigured, setGeminiConfigured] = useState(null);
  const [geminiModel, setGeminiModel] = useState('gemini-helium');
  const [lastSeq, setLastSeq] = useState(0);
  const [lastError, setLastError] = useState('');
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [replayedCount, setReplayedCount] = useState(0);
  const [isUsingCachedSnapshot, setIsUsingCachedSnapshot] = useState(false);
  const [cachedUpdatedAt, setCachedUpdatedAt] = useState('');

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set());
  const seenChatIdsRef = useRef(new Set());
  const socketRef = useRef(null);
  const retryTimerRef = useRef(null);
  const retryAttemptRef = useRef(0);
  const activeMatchRef = useRef(matchId);
  const unmountedRef = useRef(false);
  const latestSummariesRef = useRef([]);
  const latestBallsRef = useRef([]);
  const latestScoreboardRef = useRef(initialScoreboard);

  const mergeIncomingBalls = useCallback((rawList, { isReplay = false } = {}) => {
    if (!Array.isArray(rawList) || rawList.length === 0) return 0;

    const fresh = [];
    for (const item of rawList) {
      const normalized = normalizeBallFrame(item);
      if (!normalized) continue;
      if (seenSeqsRef.current.has(normalized.seq)) continue;
      seenSeqsRef.current.add(normalized.seq);
      fresh.push(normalized);
      if (normalized.seq > lastSeqRef.current) {
        lastSeqRef.current = normalized.seq;
      }
    }

    if (fresh.length === 0) return 0;

    setLastSeq(lastSeqRef.current);
    writeStoredLastSeq(activeMatchRef.current, lastSeqRef.current);

    if (isReplay) {
      setReplayedCount((prev) => prev + fresh.length);
    }

    setBalls((prev) => {
      const mergedMap = new Map();
      for (const b of prev) mergedMap.set(b.seq, b);
      for (const b of fresh) mergedMap.set(b.seq, b);
      const sorted = [...mergedMap.values()].sort((a, b) => a.seq - b.seq);
      const nextScoreboard = computeClientScoreboard(sorted);
      latestBallsRef.current = sorted;
      latestScoreboardRef.current = nextScoreboard;
      setScoreboard(nextScoreboard);
      writeCachedSnapshot(activeMatchRef.current, {
        scoreboard: nextScoreboard,
        balls: sorted,
        summaries: latestSummariesRef.current,
        lastSeq: lastSeqRef.current,
      });
      return sorted;
    });

    if (!isReplay) {
      setIsUsingCachedSnapshot(false);
    }

    return fresh.length;
  }, []);

  const appendChatMessage = useCallback((message) => {
    if (!message || typeof message !== 'object') return;
    const id = String(message.id ?? message._id ?? `${message.userId}-${message.createdAt}-${message.text}`);
    if (seenChatIdsRef.current.has(id)) return;
    seenChatIdsRef.current.add(id);

    const normalized = {
      id,
      matchId: message.matchId || activeMatchRef.current,
      userId: String(message.userId || ''),
      userName: message.userName || 'Fan',
      text: String(message.text || ''),
      createdAt: message.createdAt || new Date().toISOString(),
    };

    setChatMessages((prev) => [...prev, normalized].slice(-MAX_CHAT_MESSAGES));
  }, []);

  const prependLiveUpdate = useCallback((update) => {
    if (!update || typeof update !== 'object' || !update.id) return;
    setLiveUpdates((prev) => [update, ...prev.filter((u) => u.id !== update.id)].slice(0, 12));
  }, []);

  const upsertSummary = useCallback((rawSummary) => {
    const normalized = normalizeSummaryItem(rawSummary);
    if (!normalized) return;
    setSummaries((prev) => {
      const next = [normalized, ...prev.filter((s) => s.innings !== normalized.innings)].sort(
        (a, b) => b.innings - a.innings
      );
      latestSummariesRef.current = next;
      writeCachedSnapshot(activeMatchRef.current, {
        scoreboard: latestScoreboardRef.current,
        balls: latestBallsRef.current,
        summaries: next,
        lastSeq: lastSeqRef.current,
      });
      return next;
    });
  }, []);

  const patchCommentary = useCallback((seq, commentary) => {
    const targetSeq = Number(seq);
    if (!Number.isInteger(targetSeq) || !commentary) return;
    setBalls((prev) => {
      const idx = prev.findIndex((b) => b.seq === targetSeq);
      if (idx === -1) return prev;
      if (prev[idx].commentary === commentary) return prev;
      const next = prev.slice();
      next[idx] = { ...next[idx], commentary };
      return next;
    });
  }, []);

  const reconcileFromRest = useCallback(
    async (targetMatchId, since = 0, signal) => {
      try {
        const data = await api.getBallsSince(targetMatchId, since, { signal });
        if (unmountedRef.current || activeMatchRef.current !== targetMatchId) return;
        const list = Array.isArray(data?.balls) ? data.balls : [];
        if (list.length > 0) {
          mergeIncomingBalls(list, { isReplay: since > 0 });
        }
        setLastError('');
        setIsUsingCachedSnapshot(false);
        return true;
      } catch (err) {
        if (err?.name === 'AbortError') return false;
        if (!unmountedRef.current && activeMatchRef.current === targetMatchId) {
          setLastError(err?.message || 'Could not sync match history.');
          const cached = readCachedSnapshot(targetMatchId);
          if (cached && latestBallsRef.current.length === 0) {
            latestBallsRef.current = cached.balls;
            latestScoreboardRef.current = cached.scoreboard;
            latestSummariesRef.current = cached.summaries;
            setBalls(cached.balls);
            setScoreboard(cached.scoreboard);
            setSummaries(cached.summaries);
            setCachedUpdatedAt(cached.updatedAt);
            setIsUsingCachedSnapshot(true);
          } else if (latestScoreboardRef.current) {
            setIsUsingCachedSnapshot(true);
          }
        }
        return false;
      }
    },
    [mergeIncomingBalls]
  );

  const connectSocketRef = useRef(null);

  const scheduleReconnect = useCallback((targetMatchId) => {
    if (unmountedRef.current || activeMatchRef.current !== targetMatchId) return;
    const attempt = retryAttemptRef.current;
    const delay = BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)];
    retryAttemptRef.current = attempt + 1;
    setStatus('reconnecting');

    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
    }
    retryTimerRef.current = setTimeout(() => {
      connectSocketRef.current?.(targetMatchId, true);
    }, delay);
  }, []);

  const connectSocket = useCallback(
    (targetMatchId, isReconnect = false) => {
      if (unmountedRef.current || activeMatchRef.current !== targetMatchId) return;

      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      if (socketRef.current) {
        try {
          socketRef.current.onopen = null;
          socketRef.current.onmessage = null;
          socketRef.current.onerror = null;
          socketRef.current.onclose = null;
          socketRef.current.close();
        } catch {
          // Ignore close errors
        }
        socketRef.current = null;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus('offline');
        return;
      }

      setStatus(isReconnect ? 'reconnecting' : 'connecting');

      const url = buildWsUrl(targetMatchId, lastSeqRef.current);
      let ws;
      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect(targetMatchId);
        return;
      }

      socketRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current || activeMatchRef.current !== targetMatchId || socketRef.current !== ws) {
          ws.close();
          return;
        }
        retryAttemptRef.current = 0;
        setStatus('live');
        setLastError('');
        setIsUsingCachedSnapshot(false);
        // Reconcile any missed deliveries on reconnect using persisted lastSeq.
        if (isReconnect) {
          void reconcileFromRest(targetMatchId, lastSeqRef.current);
        }
      };

      ws.onmessage = (event) => {
        if (unmountedRef.current || activeMatchRef.current !== targetMatchId) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'ball') {
          const added = mergeIncomingBalls([msg], { isReplay: Boolean(msg.isReplay) });
          if (added > 0 && msg.scoreboard && typeof msg.scoreboard === 'object') {
            latestScoreboardRef.current = msg.scoreboard;
            setScoreboard(msg.scoreboard);
            writeCachedSnapshot(activeMatchRef.current, {
              scoreboard: msg.scoreboard,
              balls: latestBallsRef.current,
              summaries: latestSummariesRef.current,
              lastSeq: lastSeqRef.current,
            });
          }
          return;
        }

        if (msg.type === 'commentary') {
          patchCommentary(msg.seq, msg.commentary);
          return;
        }

        if (msg.type === 'chat' && msg.message) {
          appendChatMessage(msg.message);
          return;
        }

        if (msg.type === 'leaderboard' && Array.isArray(msg.leaderboard)) {
          setLeaderboard(msg.leaderboard);
          return;
        }

        if (msg.type === 'summary') {
          upsertSummary(msg);
          return;
        }

        if (msg.type === 'live_update' && msg.update) {
          prependLiveUpdate(msg.update);
        }
      };

      ws.onerror = () => {
        // Close event always follows error and drives backoff reconnection.
      };

      ws.onclose = () => {
        if (unmountedRef.current || activeMatchRef.current !== targetMatchId || socketRef.current !== ws) {
          return;
        }
        socketRef.current = null;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setStatus('offline');
          if (latestScoreboardRef.current || latestBallsRef.current.length > 0) {
            setIsUsingCachedSnapshot(true);
          }
          return;
        }
        scheduleReconnect(targetMatchId);
      };
    },
    [
      appendChatMessage,
      mergeIncomingBalls,
      patchCommentary,
      prependLiveUpdate,
      reconcileFromRest,
      scheduleReconnect,
      upsertSummary,
    ]
  );

  connectSocketRef.current = connectSocket;

  useEffect(() => {
    unmountedRef.current = false;
    activeMatchRef.current = matchId;

    // Reset per-match runtime state while hydrating cached offline snapshot immediately when offline.
    const storedSeq = readStoredLastSeq(matchId);
    const cached = readCachedSnapshot(matchId);
    seenSeqsRef.current = new Set();
    seenChatIdsRef.current = new Set();
    lastSeqRef.current = 0;
    retryAttemptRef.current = 0;

    latestBallsRef.current = [];
    latestSummariesRef.current = [];
    latestScoreboardRef.current = initialScoreboard;

    setBalls([]);
    setChatMessages([]);
    setLeaderboard([]);
    setLiveUpdates([]);
    setSummaries([]);
    setSummariesLoading(true);
    setScoreboard(initialScoreboard);
    setLastSeq(storedSeq);
    setReplayedCount(0);
    setLastError('');
    setIsLoadingHistory(true);
    setIsUsingCachedSnapshot(false);
    setCachedUpdatedAt(cached?.updatedAt || '');

    if (typeof navigator !== 'undefined' && navigator.onLine === false && cached) {
      latestBallsRef.current = cached.balls;
      latestScoreboardRef.current = cached.scoreboard;
      latestSummariesRef.current = cached.summaries;
      setBalls(cached.balls);
      setScoreboard(cached.scoreboard);
      setSummaries(cached.summaries);
      setIsUsingCachedSnapshot(true);
      setIsLoadingHistory(false);
      setSummariesLoading(false);
      setStatus('offline');
    }

    const controller = new AbortController();

    async function bootstrapMatch() {
      // Load full active ball replay (since=0) so reload always renders full history cleanly.
      const synced = await reconcileFromRest(matchId, 0, controller.signal);
      if (controller.signal.aborted || unmountedRef.current) return;

      if (!synced && cached && latestBallsRef.current.length === 0) {
        latestBallsRef.current = cached.balls;
        latestScoreboardRef.current = cached.scoreboard;
        latestSummariesRef.current = cached.summaries;
        setBalls(cached.balls);
        setScoreboard(cached.scoreboard);
        setSummaries(cached.summaries);
        setIsUsingCachedSnapshot(true);
      }

      try {
        const [lbRes, luRes, sumRes] = await Promise.allSettled([
          api.getLeaderboard(matchId, { signal: controller.signal }),
          api.getLiveUpdates(matchId, { signal: controller.signal }),
          api.getMatchSummary(matchId, { signal: controller.signal }),
        ]);
        if (!controller.signal.aborted && lbRes.status === 'fulfilled' && Array.isArray(lbRes.value?.leaderboard)) {
          setLeaderboard(lbRes.value.leaderboard);
        }
        if (!controller.signal.aborted && luRes.status === 'fulfilled' && luRes.value) {
          if (typeof luRes.value.geminiConfigured === 'boolean') {
            setGeminiConfigured(luRes.value.geminiConfigured);
          }
          if (luRes.value.model) {
            setGeminiModel(luRes.value.model);
          }
          if (Array.isArray(luRes.value.updates)) {
            setLiveUpdates(luRes.value.updates);
          }
        }
        if (!controller.signal.aborted && sumRes.status === 'fulfilled' && sumRes.value) {
          const rawList = Array.isArray(sumRes.value.summaries)
            ? sumRes.value.summaries
            : sumRes.value.summary
              ? [sumRes.value]
              : [];
          const normalized = rawList.map(normalizeSummaryItem).filter(Boolean).sort((a, b) => b.innings - a.innings);
          if (normalized.length > 0) {
            latestSummariesRef.current = normalized;
            setSummaries(normalized);
            writeCachedSnapshot(matchId, {
              scoreboard: latestScoreboardRef.current,
              balls: latestBallsRef.current,
              summaries: normalized,
              lastSeq: lastSeqRef.current,
            });
          }
        }
      } catch {
        // Non-fatal for live feed (e.g. G2 /summary route not deployed on backend yet)
      } finally {
        if (!controller.signal.aborted && !unmountedRef.current) {
          setSummariesLoading(false);
        }
      }

      setIsLoadingHistory(false);
      connectSocket(matchId, false);
    }

    void bootstrapMatch();

    const handleOnline = () => {
      if (activeMatchRef.current === matchId) {
        retryAttemptRef.current = 0;
        void reconcileFromRest(matchId, lastSeqRef.current);
        connectSocket(matchId, true);
      }
    };

    const handleOffline = () => {
      setStatus('offline');
      if (latestScoreboardRef.current || latestBallsRef.current.length > 0) {
        setIsUsingCachedSnapshot(true);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unmountedRef.current = true;
      controller.abort();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (socketRef.current) {
        try {
          socketRef.current.onopen = null;
          socketRef.current.onmessage = null;
          socketRef.current.onerror = null;
          socketRef.current.onclose = null;
          socketRef.current.close();
        } catch {
          // Ignore close errors
        }
        socketRef.current = null;
      }
    };
  }, [matchId]); // eslint-disable-line react-hooks/exhaustive-deps

  const retryNow = useCallback(() => {
    retryAttemptRef.current = 0;
    void reconcileFromRest(activeMatchRef.current, lastSeqRef.current);
    connectSocket(activeMatchRef.current, true);
  }, [connectSocket, reconcileFromRest]);

  return {
    status,
    balls,
    scoreboard,
    chatMessages,
    leaderboard,
    liveUpdates,
    summaries,
    summariesLoading,
    geminiConfigured,
    geminiModel,
    lastSeq,
    lastError,
    isLoadingHistory,
    replayedCount,
    isUsingCachedSnapshot,
    cachedUpdatedAt,
    appendChatMessage,
    prependLiveUpdate,
    upsertSummary,
    setLiveUpdates,
    setGeminiConfigured,
    setScoreboard,
    setLeaderboard,
    retryNow,
  };
}
