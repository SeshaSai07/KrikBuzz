import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, MessageSquare, Radio, Target } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.jsx';
import { LIVE_MOMENT_PHOTOS } from '../data/cricketContent.js';

export function LoginPage({ onSuccess, onContinueAsGuest }) {
  const { login, signup, loading } = useAuth();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Please enter your email and password.');
      return;
    }
    if (mode === 'signup' && !name.trim()) {
      setError('Please enter your display name.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    try {
      const user =
        mode === 'signup'
          ? await signup({ name: name.trim(), email: cleanEmail, password })
          : await login({ email: cleanEmail, password });
      setPassword('');
      onSuccess?.(user);
    } catch (err) {
      setError(err?.message || 'Authentication failed. Please check your credentials.');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:grid lg:grid-cols-12">
      {/* Desktop Split Broadcast Hero Panel */}
      <aside className="hidden lg:flex lg:col-span-6 relative bg-slate-950 text-white overflow-hidden flex-col justify-between p-10">
        <img
          src={LIVE_MOMENT_PHOTOS.crowd}
          alt="Packed cricket stadium crowd waving flags under floodlights"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-emerald-950/60"
        />

        <div className="relative z-10">
          <button
            type="button"
            onClick={onContinueAsGuest}
            className="font-display text-3xl font-bold tracking-tight text-white hover:opacity-90 transition-opacity"
          >
            Krikbuzz Live
          </button>
        </div>

        <div className="relative z-10 max-w-lg space-y-6 animate-rise-in">
          <div>
            <p className="text-xs font-semibold tracking-wider text-emerald-300 uppercase">
              Real-Time Match Centre
            </p>
            <h2 className="mt-2 font-display text-5xl font-bold leading-[1.02] tracking-tight text-white text-balance">
              Every delivery, every prediction, every fan reaction.
            </h2>
          </div>

          <ul className="space-y-3 text-sm text-slate-200">
            <li className="flex items-start gap-3">
              <Radio className="h-4 w-4 text-emerald-300 mt-0.5 shrink-0" aria-hidden="true" />
              <span>Sub-second WebSocket live scoreboard with automatic replay on reconnect</span>
            </li>
            <li className="flex items-start gap-3">
              <Target className="h-4 w-4 text-emerald-300 mt-0.5 shrink-0" aria-hidden="true" />
              <span>Call upcoming over run buckets and climb the live fan standings</span>
            </li>
            <li className="flex items-start gap-3">
              <MessageSquare className="h-4 w-4 text-emerald-300 mt-0.5 shrink-0" aria-hidden="true" />
              <span>Join moderated live fan chat alongside instant match stats Q&amp;A</span>
            </li>
          </ul>
        </div>
      </aside>

      {/* Form Column */}
      <div className="lg:col-span-6 flex flex-col min-h-screen">
        <header className="border-b border-slate-200 bg-white lg:border-b-0 lg:bg-transparent">
          <div className="mx-auto flex h-14 max-w-md lg:max-w-none items-center justify-between px-4 sm:px-8">
            <span className="lg:hidden font-display text-2xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Krikbuzz Live
            </span>
            <span className="hidden lg:inline" />
            <button
              type="button"
              onClick={onContinueAsGuest}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200/70 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to live match
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-8 sm:px-8 animate-page-in">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 animate-rise-in">
            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
              {mode === 'signup' ? 'Create your account' : 'Welcome back'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {mode === 'signup'
                ? 'Predict upcoming overs, climb the leaderboard, and join live fan chat.'
                : 'Sign in to submit over predictions and join the live fan room.'}
            </p>

            <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`min-h-[42px] rounded-lg text-sm font-semibold transition-all duration-200 ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                }}
                className={`min-h-[42px] rounded-lg text-sm font-semibold transition-all duration-200 ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign Up
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'signup' ? (
                <div className="animate-rise-in">
                  <label htmlFor="login-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Display name
                  </label>
                  <input
                    id="login-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                    required
                    maxLength={100}
                    placeholder="Your name"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 transition-colors"
                  />
                </div>
              ) : null}

              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 transition-colors"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    minLength={mode === 'signup' ? 6 : 1}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 py-2 text-sm text-slate-900 focus:border-emerald-700 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 animate-rise-in"
                >
                  {error}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[46px] rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 active:scale-[0.99] disabled:opacity-60 transition-all"
              >
                {loading
                  ? 'Please wait...'
                  : mode === 'signup'
                    ? 'Create fan account'
                    : 'Sign in'}
              </button>
            </form>

            <button
              type="button"
              onClick={onContinueAsGuest}
              className="mt-4 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Continue watching live without signing in
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
