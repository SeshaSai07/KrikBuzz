import { useCallback, useEffect, useState } from 'react';
import { api } from './services/api.js';
import { useAuth } from './hooks/useAuth.jsx';
import { useMatchSocket } from './hooks/useMatchSocket.jsx';
import { MatchCentre } from './pages/MatchCentre.jsx';
import { MatchesPage } from './pages/MatchesPage.jsx';
import { ScorecardPage } from './pages/ScorecardPage.jsx';
import { RankingsPage } from './pages/RankingsPage.jsx';
import { StoriesPage } from './pages/StoriesPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { AuthModal } from './components/AuthModal.jsx';

export function App() {
  const { user } = useAuth();
  const [view, setView] = useState('match');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');

  const [matches, setMatches] = useState([]);
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [matchesError, setMatchesError] = useState('');

  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState('');

  const loadMatches = useCallback(async () => {
    setMatchesLoading(true);
    setMatchesError('');
    try {
      const data = await api.getMatches();
      const list = Array.isArray(data?.matches) ? data.matches : [];
      setMatches(list);
      if (list.length > 0) {
        setActiveMatchId((prev) => {
          const hasCurrent = list.some((m) => (m.matchId ?? m.id) === prev);
          if (hasCurrent) return prev;
          const demoMatch = list.find((m) => (m.matchId ?? m.id) === 'demo');
          return demoMatch ? 'demo' : list[0].matchId ?? list[0].id;
        });
      }
    } catch (err) {
      setMatchesError(err?.message || 'Unable to load live matches.');
    } finally {
      setMatchesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatches();
  }, [loadMatches]);

  const activeMatch =
    matches.find((m) => (m.matchId ?? m.id) === activeMatchId) ?? matches[0] ?? null;

  // Single persistent WebSocket stream shared seamlessly across all pages.
  const socketState = useMatchSocket(activeMatchId, activeMatch?.scoreboard ?? null);

  const refreshLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    setLeaderboardError('');
    try {
      const res = await api.getLeaderboard(activeMatchId);
      if (Array.isArray(res?.leaderboard)) {
        socketState.setLeaderboard(res.leaderboard);
      }
    } catch (err) {
      setLeaderboardError(err?.message || 'Unable to refresh leaderboard.');
    } finally {
      setLeaderboardLoading(false);
    }
  }, [activeMatchId, socketState.setLeaderboard]);

  function openAuthModal(mode = 'login') {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }

  function handleNavigate(nextView) {
    setView(nextView);
  }

  function handleSelectLiveMatch(id) {
    setActiveMatchId(id);
    setView('match');
  }

  if (view === 'login') {
    return (
      <LoginPage
        onSuccess={() => setView('match')}
        onContinueAsGuest={() => setView('match')}
      />
    );
  }

  return (
    <>
      {view === 'matches' ? (
        <MatchesPage
          liveMatches={matches}
          activeMatchId={activeMatchId}
          scoreboard={socketState.scoreboard}
          connectionStatus={socketState.status}
          onSelectLiveMatch={handleSelectLiveMatch}
          onNavigate={handleNavigate}
          onNavigateLogin={() => setView('login')}
        />
      ) : view === 'scorecard' ? (
        <ScorecardPage
          activeMatch={activeMatch}
          balls={socketState.balls}
          scoreboard={socketState.scoreboard}
          connectionStatus={socketState.status}
          onNavigate={handleNavigate}
          onNavigateLogin={() => setView('login')}
        />
      ) : view === 'rankings' ? (
        <RankingsPage
          entries={socketState.leaderboard}
          currentUserId={user?.id}
          loading={leaderboardLoading}
          error={leaderboardError}
          onRefresh={() => void refreshLeaderboard()}
          onNavigate={handleNavigate}
          onNavigateLogin={() => setView('login')}
        />
      ) : view === 'stories' ? (
        <StoriesPage
          activeMatch={activeMatch}
          balls={socketState.balls}
          scoreboard={socketState.scoreboard}
          onNavigate={handleNavigate}
          onNavigateLogin={() => setView('login')}
        />
      ) : (
        <MatchCentre
          matches={matches}
          activeMatchId={activeMatchId}
          activeMatch={activeMatch}
          onSelectMatch={setActiveMatchId}
          matchesLoading={matchesLoading}
          matchesError={matchesError}
          onReloadMatches={() => void loadMatches()}
          socketState={socketState}
          leaderboardLoading={leaderboardLoading}
          leaderboardError={leaderboardError}
          onRefreshLeaderboard={() => void refreshLeaderboard()}
          onNavigate={handleNavigate}
          onOpenAuth={openAuthModal}
          onNavigateLogin={() => setView('login')}
        />
      )}

      <AuthModal
        isOpen={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
      />
    </>
  );
}

export default App;
