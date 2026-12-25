import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Info, Mic, MicOff } from 'lucide-react';
import { api } from '../services/api.js';

const SUGGESTED_QUESTIONS = [
  'What is the current score?',
  'Who is the top scorer?',
  'Who is the top bowler?',
  'How many boundaries so far?',
  'What is the current run rate?',
];

const REFUSAL_PREFIX = 'I cannot answer that from the available match data';

function getSpeechRecognitionConstructor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function AskMatch({ matchId, token }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);

  const [voiceSupported] = useState(() => Boolean(getSpeechRecognitionConstructor()));
  const [isListening, setIsListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');
  const recognitionRef = useRef(null);

  useEffect(() => {
    setHistory([]);
    setError('');
    setQuestion('');
    setVoiceStatus('');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
      setIsListening(false);
    }
  }, [matchId]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore unmount abort errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  async function submitQuestion(rawQuestion) {
    const clean = String(rawQuestion || '').trim();
    if (!clean || loading) return;

    setLoading(true);
    setError('');
    try {
      const res = await api.askMatch(matchId, clean, token);
      const answer = res?.answer || 'No answer returned.';
      const isRefusal = answer.startsWith(REFUSAL_PREFIX);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${prev.length}`,
          question: clean,
          answer,
          isRefusal,
        },
        ...prev.slice(0, 9),
      ]);
      setQuestion('');
    } catch (err) {
      setError(err?.message || 'Unable to answer right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function stopListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }

  function handleToggleVoice() {
    if (!voiceSupported || loading) return;

    if (isListening) {
      stopListening();
      setVoiceStatus('Voice input cancelled.');
      return;
    }

    const SpeechRecognition = getSpeechRecognitionConstructor();
    if (!SpeechRecognition) return;

    setError('');
    setVoiceStatus('Listening… speak your match question.');

    let finalTranscript = '';
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result?.[0]?.transcript || '';
        if (result.isFinal) {
          finalTranscript += `${text} `;
        } else {
          interim += text;
        }
      }
      const combined = `${finalTranscript}${interim}`.trim();
      if (combined) {
        setQuestion(combined.slice(0, 400));
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error || '';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setError('Microphone permission was denied. Allow mic access or type your question.');
      } else if (code === 'no-speech') {
        setVoiceStatus('No speech detected. Tap the mic to try again.');
      } else if (code !== 'aborted') {
        setError('Voice recognition hit an error. Please type your question instead.');
      }
      setIsListening(false);
      recognitionRef.current = null;
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
      const cleanFinal = finalTranscript.trim();
      if (cleanFinal) {
        setVoiceStatus(`Captured: "${cleanFinal}"`);
        void submitQuestion(cleanFinal);
      } else {
        setVoiceStatus((prev) => (prev.startsWith('Listening') ? '' : prev));
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
      setError('Unable to start microphone. Please type your question.');
      setVoiceStatus('');
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (isListening) stopListening();
    void submitQuestion(question);
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Ask the Match</h2>
        <p className="text-xs text-slate-500">
          Grounded strictly in recorded deliveries — refuses unstored facts or predictions.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <label htmlFor="ask-match-input" className="block text-xs font-medium text-slate-700">
          Ask a match question (type or speak)
        </label>
        <div className="flex gap-2">
          <input
            id="ask-match-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={400}
            placeholder="e.g. Who has the most runs?"
            disabled={loading}
            className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700"
          />
          <button
            type="button"
            onClick={handleToggleVoice}
            disabled={!voiceSupported || loading}
            aria-pressed={isListening}
            aria-label={
              !voiceSupported
                ? 'Voice input not supported in this browser'
                : isListening
                  ? 'Stop listening'
                  : 'Ask by voice'
            }
            title={
              !voiceSupported
                ? 'Voice input is not supported in this browser'
                : isListening
                  ? 'Tap to stop listening'
                  : 'Tap to speak your question'
            }
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition-colors shrink-0 ${
              !voiceSupported
                ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                : isListening
                  ? 'border-red-500 bg-red-600 text-white hover:bg-red-700 animate-pulse'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isListening ? (
              <MicOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="submit"
            disabled={loading || question.trim().length === 0}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:bg-slate-300 disabled:text-slate-600 transition-colors shrink-0 whitespace-nowrap"
          >
            {loading ? 'Asking...' : 'Ask'}
          </button>
        </div>

        {/* Accessible live voice status notice */}
        {isListening || voiceStatus ? (
          <p
            role="status"
            aria-live="polite"
            className={`text-xs font-medium ${
              isListening ? 'text-red-700' : 'text-emerald-800'
            }`}
          >
            {voiceStatus || 'Listening…'}
          </p>
        ) : !voiceSupported ? (
          <p className="text-[11px] text-slate-500">
            Voice input unavailable in this browser — type a question or tap a quick prompt.
          </p>
        ) : null}
      </form>

      {/* Suggested stat prompts */}
      <div>
        <p className="text-xs font-medium text-slate-600 mb-2">Quick questions</p>
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={loading}
              onClick={() => void submitQuestion(prompt)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 transition-colors"
            >
              <span>{prompt}</span>
              <ArrowUpRight className="h-3 w-3 text-slate-400 shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      ) : null}

      {/* Answers thread */}
      <div className="space-y-2.5" aria-live="polite">
        {history.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center">
            <p className="text-sm font-medium text-slate-700">Ask anything about this match</p>
            <p className="mt-1 text-xs text-slate-500">
              Try a quick prompt above or use the mic to pull verified live stats.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className={`rounded-xl border p-3.5 text-sm ${
                item.isRefusal
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-slate-200 bg-white text-slate-900'
              }`}
            >
              <p className="text-xs font-semibold text-slate-600">{item.question}</p>
              <div className="mt-1.5 flex items-start gap-2">
                {item.isRefusal ? (
                  <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                ) : null}
                <p className="leading-relaxed break-words">{item.answer}</p>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
