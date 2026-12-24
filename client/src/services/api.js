const TOKEN_KEY = 'krikbuzz_auth_token';

function stripTrailingSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

export function getApiBaseUrl() {
  const configured = import.meta.env?.VITE_API_BASE_URL;
  if (configured && configured.trim()) {
    return stripTrailingSlash(configured);
  }
  if (typeof window !== 'undefined' && window.location.port === '5173') {
    return 'http://localhost:5000';
  }
  // Same-origin fallback when served directly by Express (e.g. AI Studio preview / single-server deploy)
  return '';
}

export function getWsBaseUrl() {
  const configuredWs = import.meta.env?.VITE_WS_BASE_URL;
  if (configuredWs && configuredWs.trim()) {
    return stripTrailingSlash(configuredWs);
  }

  const configuredApi = import.meta.env?.VITE_API_BASE_URL;
  if (configuredApi && configuredApi.trim()) {
    try {
      const parsed = new URL(stripTrailingSlash(configuredApi));
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}`;
    } catch {
      // Fall through to location-based derivation
    }
  }

  if (typeof window !== 'undefined') {
    if (window.location.port === '5173') {
      return 'ws://localhost:5000';
    }
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.host}`;
  }

  return 'ws://localhost:5000';
}

export function getStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function buildWsUrl(matchId, since = 0) {
  const base = getWsBaseUrl();
  const safeMatch = encodeURIComponent(matchId || 'demo');
  const safeSince = Number.isInteger(since) && since >= 0 ? since : 0;
  return `${base}/ws?matchId=${safeMatch}&since=${safeSince}`;
}

export class ApiError extends Error {
  constructor(message, { status = 0, data = null, retryAfter = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.reason = data?.reason || '';
    this.retryAfter = retryAfter;
  }
}

async function request(path, { method = 'GET', body, token, signal } = {}) {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path}`;
  const headers = { Accept: 'application/json' };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const authToken = token !== undefined ? token : getStoredToken();
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw err;
    }
    throw new ApiError('Unable to reach server. Check your connection and try again.', {
      status: 0,
    });
  }

  const retryHeader = response.headers?.get?.('Retry-After');
  const parsedRetry = retryHeader ? Number.parseInt(retryHeader, 10) : null;
  const retryAfter = Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : null;

  let data = null;
  const contentType = response.headers?.get?.('Content-Type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    try {
      const text = await response.text();
      data = text ? { error: text } : null;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      data?.error ||
      data?.message ||
      (response.status === 401
        ? 'Please sign in to continue.'
        : response.status === 403
          ? 'Admin permission required.'
          : response.status === 429
            ? 'Too many messages sent. Please wait a moment.'
            : `Request failed (${response.status}).`);
    throw new ApiError(message, {
      status: response.status,
      data,
      retryAfter,
    });
  }

  return data;
}

export const api = {
  getHealth: (options) => request('/api/health', options),

  signup: ({ name, email, password }) =>
    request('/api/auth/signup', {
      method: 'POST',
      body: { name, email, password },
      token: '',
    }),

  login: ({ email, password }) =>
    request('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      token: '',
    }),

  getMatches: (options) => request('/api/matches', options),

  getBallsSince: (matchId, since = 0, options) => {
    const safeSince = Number.isInteger(since) && since >= 0 ? since : 0;
    return request(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${safeSince}`,
      options
    );
  },

  submitPrediction: (matchId, { innings, over, bucket }, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      body: { innings, over, bucket },
      token,
    }),

  getLeaderboard: (matchId, options) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`, options),

  sendChatMessage: (matchId, text, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      body: { text },
      token,
    }),

  askMatch: (matchId, question, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: { question },
      token,
    }),

  simulateMatch: (matchId, payload = { action: 'step' }, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      body: payload,
      token,
    }),

  getLiveUpdates: (matchId, options) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/live-updates`, options),

  generateLiveUpdate: (matchId, payload = {}, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/live-updates`, {
      method: 'POST',
      body: payload,
      token,
    }),
};
