import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Clock, Send } from 'lucide-react';
import { api } from '../services/api.js';

const MAX_CHAT_LENGTH = 280;

function formatTime(iso) {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function ChatPanel({
  matchId,
  messages = [],
  onMessageSent,
  user,
  token,
  isAuthenticated,
  onRequireAuth,
}) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [moderationError, setModerationError] = useState('');
  const [generalError, setGeneralError] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const listEndRef = useRef(null);

  useEffect(() => {
    if (cooldownSeconds <= 0) return undefined;
    const timer = setTimeout(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const trimmedLength = text.trim().length;
  const remaining = MAX_CHAT_LENGTH - text.length;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    const clean = text.trim();
    if (!clean || clean.length > MAX_CHAT_LENGTH || cooldownSeconds > 0 || sending) {
      return;
    }

    setSending(true);
    setModerationError('');
    setGeneralError('');

    try {
      const res = await api.sendChatMessage(matchId, clean, token);
      if (res?.message) {
        onMessageSent?.(res.message);
      }
      setText('');
    } catch (err) {
      if (err?.status === 422) {
        setModerationError(
          err.reason || err.message || 'Message rejected by moderation guidelines.'
        );
      } else if (err?.status === 429) {
        const seconds = err.retryAfter || 10;
        setCooldownSeconds(seconds);
        setGeneralError('');
      } else if (err?.status === 401) {
        setGeneralError('Your session expired. Please sign in again.');
      } else {
        setGeneralError(err?.message || 'Failed to send message.');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col h-full min-h-[380px] space-y-3">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Fan Chat</h2>
        <p className="text-xs text-slate-500">
          Live moderated room · max 5 messages per 10s.
        </p>
      </div>

      {/* Scrollable realtime chat feed */}
      <div
        className="flex-1 min-h-[240px] max-h-[380px] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5"
        aria-live="polite"
        aria-label="Live fan chat messages"
      >
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-slate-700">No chat messages yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Start the conversation about the current over.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = user?.id && String(msg.userId) === String(user.id);
            return (
              <div
                key={msg.id}
                className={`rounded-xl px-3 py-2 text-sm border ${
                  isOwn
                    ? 'bg-emerald-50 border-emerald-200 text-slate-900 ml-6'
                    : 'bg-white border-slate-200 text-slate-900 mr-6'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className={`font-semibold truncate ${isOwn ? 'text-emerald-900' : 'text-slate-700'}`}>
                    {isOwn ? 'You' : msg.userName}
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                    {formatTime(msg.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-800 break-words leading-snug">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* 422 Moderation Rejection Banner */}
      {moderationError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-xs text-red-900"
        >
          <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Message blocked by moderation</p>
            <p className="mt-0.5 text-red-800">{moderationError}</p>
          </div>
        </div>
      ) : null}

      {/* 429 Rate Limit Countdown Notice */}
      {cooldownSeconds > 0 ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900"
        >
          <Clock className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
          <span>
            Rate limit reached. You can send again in{' '}
            <span className="font-mono-num font-bold">{cooldownSeconds}s</span>.
          </span>
        </div>
      ) : null}

      {generalError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
          {generalError}
        </p>
      ) : null}

      {isAuthenticated ? (
        <form onSubmit={handleSubmit} className="space-y-2">
          <label htmlFor="fan-chat-input" className="sr-only">
            Send a chat message
          </label>
          <div className="flex gap-2">
            <input
              id="fan-chat-input"
              type="text"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (moderationError) setModerationError('');
              }}
              maxLength={MAX_CHAT_LENGTH}
              placeholder="Share a reaction..."
              disabled={sending}
              className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700"
            />
            <button
              type="submit"
              disabled={sending || cooldownSeconds > 0 || trimmedLength === 0}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-sm font-semibold text-white hover:bg-emerald-900 disabled:bg-slate-300 disabled:text-slate-600 transition-colors shrink-0"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">
                {cooldownSeconds > 0 ? `${cooldownSeconds}s` : 'Send'}
              </span>
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Keep it respectful for all fans.</span>
            <span className={`font-mono-num ${remaining < 30 ? 'text-amber-700 font-semibold' : ''}`}>
              {remaining} left
            </span>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={onRequireAuth}
          className="w-full min-h-[44px] rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
        >
          Sign in to join chat
        </button>
      )}
    </div>
  );
}
