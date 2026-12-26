import { GoogleGenAI } from '@google/genai';
import {
  REFUSAL_MESSAGE,
  answerQuestionDeterministically,
  isUnanswerableQuestion,
} from './matchStats.js';
import {
  buildFallbackInningsSummary,
  normalizeThreeHighlights,
} from './summaryService.js';

const DEFAULT_MODEL = 'gemini-helium';
const DEFAULT_COMMENTARY_TIMEOUT_MS = 4500;
const DEFAULT_MODERATION_TIMEOUT_MS = 4000;
const DEFAULT_ASK_TIMEOUT_MS = 7000;
const DEFAULT_LIVE_UPDATE_TIMEOUT_MS = 10000;
const DEFAULT_SUMMARY_TIMEOUT_MS = 5500;

// Deterministic zero-latency blocklist catches obvious abuse/threats before spending Gemini quota.
const BLOCKLIST_PATTERNS = [
  { pattern: /\b(kill yourself|kys|i will kill you|murder you|die bitch)\b/i, reason: 'Threatening or harmful language' },
  { pattern: /\b(fuck(ing|er|off)?|motherfucker|asshole|bastard|bitch|slut|whore|cunt|dickhead|chutiya|madarchod|behenchod|bhosdike|harami)\b/i, reason: 'Abusive or profane language' },
  { pattern: /\b(nigger|faggot|retard(ed)?|spic|kike)\b/i, reason: 'Hate speech or slur' },
  { pattern: /\b(scam link|free crypto|send btc|click here to win)\b/i, reason: 'Spam or scam message' },
];

export function formatFallbackCommentary(ball = {}) {
  const batsman = ball.batsman || 'Batter';
  const bowler = ball.bowler || 'Bowler';
  const runs = Number(ball.runs ?? 0);
  const extras = Number(ball.extras ?? 0);
  const isLegal = ball.isLegal !== false;
  const isWicket = Boolean(ball.isWicket);
  const wicketType = ball.wicketType || 'out';

  if (isWicket) {
    return `Wicket! ${batsman} is ${wicketType} off ${bowler}.`;
  }
  if (!isLegal) {
    return `Extra delivery by ${bowler}, ${extras} extra run${extras === 1 ? '' : 's'} added.`;
  }
  if (runs === 6) {
    return `Six! ${batsman} hits ${bowler} for six.`;
  }
  if (runs === 4) {
    return `Four! ${batsman} scores a boundary off ${bowler}.`;
  }
  if (runs === 0) {
    return `Dot ball by ${bowler} to ${batsman}.`;
  }
  return `${batsman} takes ${runs} run${runs === 1 ? '' : 's'} off ${bowler}.`;
}

function clampSingleLineCommentary(text, maxWords = 22) {
  const singleLine = String(text || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!singleLine) return '';
  const words = singleLine.split(' ');
  return words.length <= maxWords ? singleLine : words.slice(0, maxWords).join(' ');
}

function extractRestGeminiText(data) {
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map((p) => p?.text || '').join('').trim();
}

function stripJsonFences(raw) {
  return String(raw || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

function checkBlocklist(text) {
  for (const entry of BLOCKLIST_PATTERNS) {
    if (entry.pattern.test(text)) {
      return { allowed: false, reason: entry.reason, source: 'blocklist' };
    }
  }
  return null;
}

function withTimeout(promise, timeoutMs, label) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${timeoutMs}ms`);
      err.name = 'TimeoutError';
      err.statusCode = 504;
      reject(err);
    }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
  });
}

function mapGeminiError(error) {
  const rawMessage = String(error?.message || 'Gemini API request failed');
  const status =
    Number(error?.status ?? error?.statusCode ?? error?.code) ||
    (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')
      ? 429
      : rawMessage.includes('403') || rawMessage.includes('PERMISSION_DENIED')
        ? 403
        : rawMessage.includes('404') || rawMessage.includes('NOT_FOUND')
          ? 404
          : rawMessage.includes('API_KEY_INVALID')
            ? 400
            : 502);

  let message = 'Unable to generate a live Gemini update right now.';
  if (status === 400 && rawMessage.includes('API_KEY_INVALID')) {
    message = 'Gemini API key appears invalid. Check your key in Settings > Secrets.';
  } else if (status === 403) {
    message = 'Gemini API permission denied. Check your API key in Settings > Secrets.';
  } else if (status === 429) {
    message = 'Gemini rate limit or quota reached. Please wait a moment and try again.';
  } else if (status === 404) {
    message = `Configured Gemini model was not found (${rawMessage}).`;
  } else if (status === 504 || error?.name === 'TimeoutError') {
    message = 'Gemini took too long to respond. Please try again.';
  }

  const mapped = new Error(message);
  mapped.statusCode = status;
  mapped.code = status === 429 ? 'GEMINI_RATE_LIMITED' : 'GEMINI_UPSTREAM_ERROR';
  return mapped;
}

const LIVE_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    headline: {
      type: 'string',
      description: 'Crisp broadcast headline summarizing what just happened (max 10 words).',
    },
    momentumTag: {
      type: 'string',
      description: 'Short 1-3 word momentum label such as Wicket Surge, Boundary Blitz, Tight Spell, Steady Build, or Early Strike.',
    },
    summary: {
      type: 'string',
      description: 'Two concise sentences summarizing the live match score and most recent action strictly from MATCH_DATA.',
    },
    keyHighlights: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 3 short factual highlights grounded strictly in MATCH_DATA (wickets, boundaries, top performers, run rate).',
    },
    tacticalNote: {
      type: 'string',
      description: 'One concise sentence on the current batting vs bowling contest based strictly on recorded stats.',
    },
  },
  required: ['headline', 'momentumTag', 'summary', 'keyHighlights', 'tacticalNote'],
};

const INNINGS_SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Concise 1-2 sentence innings recap grounded strictly in INNINGS_STATS.',
    },
    highlights: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exactly 3 short factual highlights (top scorer, leading bowler/wickets, boundaries/scoring rate).',
    },
  },
  required: ['summary', 'highlights'],
};

/**
 * Creates a server-side Google Gemini wrapper powered by @google/genai Interactions API.
 * Uses `ai.interactions.create` with `store: false` and `gemini-helium` by default.
 * Preserves optional `fetchImpl` injection for isolated unit tests.
 */
export function createAiService(options = {}) {
  const {
    apiKey = process.env.GEMINI_API_KEY?.trim() || '',
    model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
    aiClient = null,
    fetchImpl = null,
    commentaryTimeoutMs = DEFAULT_COMMENTARY_TIMEOUT_MS,
    moderationTimeoutMs = DEFAULT_MODERATION_TIMEOUT_MS,
    askTimeoutMs = DEFAULT_ASK_TIMEOUT_MS,
    liveUpdateTimeoutMs = DEFAULT_LIVE_UPDATE_TIMEOUT_MS,
    summaryTimeoutMs = DEFAULT_SUMMARY_TIMEOUT_MS,
    logger = console,
  } = options;

  const isConfigured = Boolean(apiKey || aiClient);

  let sdkClient = aiClient;
  function getSdkClient() {
    if (sdkClient) return sdkClient;
    if (!apiKey) return null;
    sdkClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    return sdkClient;
  }

  async function callViaMockFetch({ systemInstruction, prompt, timeoutMs, jsonMode, maxOutputTokens }) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const body = {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: jsonMode ? 0 : 0.3,
          maxOutputTokens,
          ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      };
      if (systemInstruction) {
        body.systemInstruction = { parts: [{ text: systemInstruction }] };
      }

      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        logger.error(`[aiService] Gemini HTTP ${response.status} — using fallback`);
        return null;
      }

      const data = await response.json();
      return extractRestGeminiText(data) || null;
    } catch (error) {
      logger.error(`[aiService] Gemini call failed (${error.name}): ${error.message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function callGemini({
    systemInstruction,
    prompt,
    timeoutMs,
    jsonMode = false,
    schema = null,
    maxOutputTokens = 120,
    thinkingLevel = 'low',
    throwOnError = false,
  }) {
    if (!isConfigured) {
      if (throwOnError) {
        const missingErr = new Error(
          'Gemini API key is not configured yet. Add GEMINI_API_KEY in Settings > Secrets to enable live AI updates.'
        );
        missingErr.statusCode = 503;
        missingErr.code = 'GEMINI_KEY_MISSING';
        throw missingErr;
      }
      return null;
    }

    if (typeof fetchImpl === 'function') {
      return callViaMockFetch({ systemInstruction, prompt, timeoutMs, jsonMode, maxOutputTokens });
    }

    const client = getSdkClient();
    if (!client) {
      if (throwOnError) {
        const missingErr = new Error(
          'Gemini API key is not configured yet. Add GEMINI_API_KEY in Settings > Secrets to enable live AI updates.'
        );
        missingErr.statusCode = 503;
        missingErr.code = 'GEMINI_KEY_MISSING';
        throw missingErr;
      }
      return null;
    }

    try {
      const request = {
        model,
        input: prompt,
        store: false,
      };
      if (systemInstruction) {
        request.system_instruction = systemInstruction;
      }
      if (thinkingLevel) {
        request.generation_config = { thinking_level: thinkingLevel };
      }
      if (jsonMode) {
        request.response_format = schema
          ? { type: 'text', mime_type: 'application/json', schema }
          : { type: 'text', mime_type: 'application/json' };
      }

      const interaction = await withTimeout(
        client.interactions.create(request),
        timeoutMs,
        'Gemini interaction'
      );
      return (interaction?.output_text || '').trim() || null;
    } catch (error) {
      logger.error(`[aiService] Gemini interaction failed: ${error?.message || error}`);
      if (throwOnError) {
        throw mapGeminiError(error);
      }
      return null;
    }
  }

  /**
   * M6a: Single-ball grounded commentary (<= 22 words, one line).
   * Never throws unhandled errors during background live ball fan-out.
   */
  async function generateBallCommentary(ball = {}) {
    const ballFacts = {
      runs: ball.runs ?? 0,
      extras: ball.extras ?? 0,
      totalRuns: ball.totalRuns ?? Number(ball.runs ?? 0) + Number(ball.extras ?? 0),
      isLegal: ball.isLegal !== false,
      isWicket: Boolean(ball.isWicket),
      wicketType: ball.wicketType ?? null,
      batsman: ball.batsman ?? '',
      bowler: ball.bowler ?? '',
      over: ball.over ?? 0,
      ballInOver: ball.ballInOver ?? null,
    };

    const text = await callGemini({
      systemInstruction:
        'Write exactly one crisp cricket commentary line (max 22 words). Use ONLY facts in the JSON. Do not invent crowd noise, stadium names, or player histories.',
      prompt: `BALL_JSON: ${JSON.stringify(ballFacts)}`,
      timeoutMs: commentaryTimeoutMs,
      thinkingLevel: 'minimal',
    });

    const cleaned = clampSingleLineCommentary(text, 22);
    if (cleaned) {
      return cleaned;
    }
    return formatFallbackCommentary(ballFacts);
  }

  /**
   * M5: Two-stage chat moderation (fast blocklist pre-check -> Gemini JSON verdict).
   */
  async function moderateChat(text) {
    const trimmed = String(text || '').trim();
    const blocked = checkBlocklist(trimmed);
    if (blocked) {
      return blocked;
    }

    const rawVerdict = await callGemini({
      systemInstruction:
        'You are a strict live cricket chat moderator. Classify whether the message is safe for fans. Block abuse, hate speech, slurs, threats, harassment, or spam. Reply ONLY with valid JSON: {"allowed": boolean, "reason": string}.',
      prompt: `MESSAGE: ${JSON.stringify(trimmed)}`,
      timeoutMs: moderationTimeoutMs,
      jsonMode: true,
      schema: {
        type: 'object',
        properties: {
          allowed: { type: 'boolean' },
          reason: { type: 'string' },
        },
        required: ['allowed', 'reason'],
      },
      thinkingLevel: 'minimal',
    });

    if (!rawVerdict) {
      return { allowed: true, reason: 'blocklist_passed_ai_unavailable', source: 'fallback' };
    }

    try {
      const parsed = JSON.parse(stripJsonFences(rawVerdict));
      if (typeof parsed?.allowed === 'boolean') {
        return {
          allowed: parsed.allowed,
          reason:
            typeof parsed.reason === 'string' && parsed.reason.trim()
              ? parsed.reason.trim()
              : parsed.allowed
                ? 'approved'
                : 'Message violates community guidelines',
          source: 'gemini',
        };
      }
    } catch {
      logger.error('[aiService] Failed to parse Gemini moderation JSON — using blocklist fallback');
    }

    return { allowed: true, reason: 'blocklist_passed_parse_fallback', source: 'fallback' };
  }

  /**
   * M6b: Grounded "Ask the Match" Q&A.
   */
  async function askMatch(question, stats) {
    const trimmed = String(question || '').trim();
    if (!trimmed || isUnanswerableQuestion(trimmed)) {
      return REFUSAL_MESSAGE;
    }

    const llmAnswer = await callGemini({
      systemInstruction: `Answer ONLY using the provided MATCH_DATA JSON. Never invent numbers, players, or future predictions. Keep your answer concise (1-3 sentences). If the data cannot answer the question, reply verbatim: '${REFUSAL_MESSAGE}'`,
      prompt: `MATCH_DATA: ${JSON.stringify(stats)}\nQUESTION: ${trimmed}`,
      timeoutMs: askTimeoutMs,
      maxOutputTokens: 200,
      thinkingLevel: 'low',
    });

    if (llmAnswer) {
      return llmAnswer;
    }

    return answerQuestionDeterministically(trimmed, stats);
  }

  /**
   * Live Match Pulse: generates a structured real-time broadcast update strictly grounded
   * in the live demo match state using Gemini. Throws explicit errors when GEMINI_API_KEY
   * is missing or upstream fails so the client always shows an honest status.
   */
  async function generateLiveMatchUpdate(stats, { trigger = 'manual', recentChat = [] } = {}) {
    const safeChat = Array.isArray(recentChat)
      ? recentChat.slice(-5).map((m) => ({
          user: String(m.userName || 'Fan').slice(0, 40),
          text: String(m.text || '').slice(0, 140),
        }))
      : [];

    const payload = {
      trigger,
      match: {
        title: stats?.title,
        teamA: stats?.teamA,
        teamB: stats?.teamB,
        currentInnings: stats?.currentInnings,
        scoreboard: stats?.scoreboard,
        boundaries: stats?.boundaries,
        topScorer: stats?.topScorer,
        topBowler: stats?.topBowler,
        recentBalls: stats?.recentBalls,
        recentWickets: (stats?.wicketsList || []).slice(-3),
        totalDeliveries: stats?.totalDeliveries ?? 0,
      },
      recentFanChat: safeChat,
    };

    const raw = await callGemini({
      systemInstruction:
        'You are the lead live broadcast editor for Krikbuzz Live. Produce a crisp, energetic live match update grounded strictly in the provided MATCH_DATA JSON. Do NOT invent stadium names, weather, player histories, or future match winners. Output valid JSON matching the schema.',
      prompt: `MATCH_DATA: ${JSON.stringify(payload)}`,
      timeoutMs: liveUpdateTimeoutMs,
      jsonMode: true,
      schema: LIVE_UPDATE_SCHEMA,
      thinkingLevel: 'low',
      throwOnError: true,
    });

    let parsed;
    try {
      parsed = JSON.parse(stripJsonFences(raw));
    } catch {
      const err = new Error('Gemini returned an unreadable live update format. Please try again.');
      err.statusCode = 502;
      err.code = 'GEMINI_PARSE_ERROR';
      throw err;
    }

    const sb = stats?.scoreboard || {};
    const seq = Number(sb.lastSeq ?? stats?.totalDeliveries ?? 0);

    return {
      id: `gem-${Date.now()}-${seq}`,
      matchId: stats?.matchId || 'demo',
      seq,
      model,
      trigger,
      scoreSnapshot: `${sb.runs ?? 0}/${sb.wickets ?? 0} (${sb.overs ?? '0.0'})`,
      headline: String(parsed?.headline || 'Live Match Update').trim(),
      momentumTag: String(parsed?.momentumTag || 'Live Pulse').trim(),
      summary: String(parsed?.summary || '').trim(),
      keyHighlights: Array.isArray(parsed?.keyHighlights)
        ? parsed.keyHighlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 4)
        : [],
      tacticalNote: String(parsed?.tacticalNote || '').trim(),
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * G2: Grounded AI innings summary + exactly 3 highlights.
   * Immediately falls back to deterministic template if key is missing, rate-limited (429), or timed out.
   */
  async function generateInningsSummary(stats, innings = 1) {
    const inn = Number(innings) === 2 ? 2 : 1;
    const fallback = buildFallbackInningsSummary(stats, inn);

    const raw = await callGemini({
      systemInstruction:
        'Summarize this completed cricket innings in 1-2 crisp sentences and provide EXACTLY 3 factual bullet highlights using ONLY INNINGS_STATS JSON. Never invent players, venues, weather, or match winners. Reply with JSON matching the schema.',
      prompt: `INNINGS_STATS: ${JSON.stringify(stats)}`,
      timeoutMs: summaryTimeoutMs,
      jsonMode: true,
      schema: INNINGS_SUMMARY_SCHEMA,
      maxOutputTokens: 260,
      thinkingLevel: 'minimal',
      throwOnError: false,
    });

    if (!raw) {
      return fallback;
    }

    try {
      const parsed = JSON.parse(stripJsonFences(raw));
      const summary = String(parsed?.summary || '').trim();
      if (!summary) {
        return fallback;
      }
      return {
        innings: inn,
        summary,
        highlights: normalizeThreeHighlights(parsed?.highlights, fallback.highlights),
        source: 'gemini',
      };
    } catch {
      logger.warn('[aiService] Failed to parse Gemini innings summary JSON — using deterministic fallback');
      return fallback;
    }
  }

  return {
    isConfigured,
    model,
    generateBallCommentary,
    moderateChat,
    askMatch,
    generateLiveMatchUpdate,
    generateInningsSummary,
  };
}

const defaultAiService = createAiService();

export async function generateBallCommentary(ball) {
  return defaultAiService.generateBallCommentary(ball);
}

export async function moderateChat(text) {
  return defaultAiService.moderateChat(text);
}

export async function askMatch(question, stats) {
  return defaultAiService.askMatch(question, stats);
}

export async function generateLiveMatchUpdate(stats, context) {
  return defaultAiService.generateLiveMatchUpdate(stats, context);
}

export async function generateInningsSummary(stats, innings) {
  return defaultAiService.generateInningsSummary(stats, innings);
}
