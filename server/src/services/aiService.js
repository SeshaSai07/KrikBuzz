import {
  REFUSAL_MESSAGE,
  answerQuestionDeterministically,
  isUnanswerableQuestion,
} from './matchStats.js';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_COMMENTARY_TIMEOUT_MS = 3500;
const DEFAULT_MODERATION_TIMEOUT_MS = 3000;
const DEFAULT_ASK_TIMEOUT_MS = 6000;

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

function extractGeminiText(data) {
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map((p) => p?.text || '').join('').trim();
}

function checkBlocklist(text) {
  for (const entry of BLOCKLIST_PATTERNS) {
    if (entry.pattern.test(text)) {
      return { allowed: false, reason: entry.reason, source: 'blocklist' };
    }
  }
  return null;
}

/**
 * Creates a resilient Google Gemini REST API wrapper using native fetch + AbortController.
 * Never throws unhandled errors when GEMINI_API_KEY is missing, times out, or returns 429.
 */
export function createAiService(options = {}) {
  const {
    apiKey = process.env.GEMINI_API_KEY?.trim() || '',
    model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
    fetchImpl = globalThis.fetch,
    commentaryTimeoutMs = DEFAULT_COMMENTARY_TIMEOUT_MS,
    moderationTimeoutMs = DEFAULT_MODERATION_TIMEOUT_MS,
    askTimeoutMs = DEFAULT_ASK_TIMEOUT_MS,
    logger = console,
  } = options;

  async function callGemini({ systemInstruction, prompt, timeoutMs, jsonMode = false, maxOutputTokens = 120 }) {
    if (!apiKey || typeof fetchImpl !== 'function') {
      return null;
    }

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
      return extractGeminiText(data) || null;
    } catch (error) {
      logger.error(`[aiService] Gemini call failed (${error.name}): ${error.message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * M6a: Single-ball grounded commentary (<= 22 words, one line).
   * Always falls back deterministically without throwing.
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
    });

    const cleaned = clampSingleLineCommentary(text, 22);
    if (cleaned) {
      return cleaned;
    }
    return formatFallbackCommentary(ballFacts);
  }

  /**
   * M5: Two-stage chat moderation (fast blocklist pre-check -> Gemini Flash-Lite JSON verdict).
   * On Gemini timeout / 429 / missing key, falls back to approved ONLY after the blocklist passed.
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
    });

    if (!rawVerdict) {
      return { allowed: true, reason: 'blocklist_passed_ai_unavailable', source: 'fallback' };
    }

    try {
      const cleaned = rawVerdict
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      if (typeof parsed?.allowed === 'boolean') {
        return {
          allowed: parsed.allowed,
          reason: typeof parsed.reason === 'string' && parsed.reason.trim()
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
   * Refuses future predictions & off-match trivia BEFORE calling Gemini, and falls back
   * to deterministic JS answers when Gemini is unavailable/429.
   */
  async function askMatch(question, stats) {
    const trimmed = String(question || '').trim();
    if (!trimmed || isUnanswerableQuestion(trimmed)) {
      return REFUSAL_MESSAGE;
    }

    const llmAnswer = await callGemini({
      systemInstruction: `Answer ONLY using the provided MATCH_DATA JSON. Never invent numbers, players, or future predictions. If the data cannot answer the question, reply verbatim: '${REFUSAL_MESSAGE}'`,
      prompt: `MATCH_DATA: ${JSON.stringify(stats)}\nQUESTION: ${trimmed}`,
      timeoutMs: askTimeoutMs,
      maxOutputTokens: 200,
    });

    if (llmAnswer) {
      return llmAnswer;
    }

    return answerQuestionDeterministically(trimmed, stats);
  }

  return {
    generateBallCommentary,
    moderateChat,
    askMatch,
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
