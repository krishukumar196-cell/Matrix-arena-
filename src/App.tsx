import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { isFirebaseConfigured } from './lib/firebase';
import { installGlobalTapSound } from './lib/soundEffects';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { NotificationProvider } from './hooks/useNotifications';
import { PlayerConfigProvider } from './hooks/usePlayerConfig';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { OpeningSplashAnimation } from './components/OpeningSplashAnimation';
import { StayInGameModal } from './components/StayInGameModal';
import { LobbyPage } from './pages/LobbyPage';
import { AuthPage } from './pages/AuthPage';
import { SetupGuidePage } from './pages/SetupGuidePage';
import { BrowseCategoryPage } from './pages/BrowseCategoryPage';
import { TournamentListPage } from './pages/TournamentListPage';
import { TournamentDetailPage } from './pages/TournamentDetailPage';
import { MyMatchesPage } from './pages/MyMatchesPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { PayoutsPage } from './pages/PayoutsPage';
import { WalletPage } from './pages/WalletPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { AssistantPage } from './pages/AssistantPage';
import { TermsPage } from './pages/TermsPage';
import { HelpPage } from './pages/HelpPage';

const INTRO_SEEN_SESSION_KEY = 'matrix_intro_seen_v1';

function AppRoutes() {
  const { user, authReady } = useAuth();
  const [introComplete, setIntroComplete] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(INTRO_SEEN_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [communityPopupOpen, setCommunityPopupOpen] = useState(false);
  const popupShownRef = useRef(false);

  const handleIntroComplete = useCallback(() => {
    setIntroComplete(true);
    try {
      window.sessionStorage.setItem(INTRO_SEEN_SESSION_KEY, '1');
    } catch {
      // Ignore sessionStorage errors
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user || !introComplete || popupShownRef.current) return;
    popupShownRef.current = true;
    const timer = window.setTimeout(() => {
      setCommunityPopupOpen(true);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [authReady, user, introComplete]);

  const mainContent = !authReady ? null : !user ? (
    <Routes>
      <Route path="/setup" element={<SetupGuidePage />} />
      <Route path="/auth" element={<AuthPage />} />
      <Route path="*" element={<AuthPage />} />
    </Routes>
  ) : null;

  if (!authReady || !user) {
    return (
      <>
        {mainContent}
        {!introComplete && (
          <OpeningSplashAnimation
            authReady={authReady}
            onComplete={handleIntroComplete}
          />
        )}
      </>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/setup" element={<SetupGuidePage />} />
        <Route
          path="*"
          element={
            <Layout>
              <Routes>
                <Route path="/" element={<LobbyPage />} />
                <Route path="/browse/:category" element={<BrowseCategoryPage />} />
                <Route path="/browse/:category/:mode" element={<TournamentListPage />} />
                <Route path="/contests/:status" element={<TournamentListPage />} />
                <Route path="/tournaments/:tournamentId" element={<TournamentDetailPage />} />
                <Route path="/matches" element={<MyMatchesPage />} />
                <Route path="/leaderboard" element={<LeaderboardPage />} />
                <Route path="/payouts" element={<PayoutsPage />} />
                <Route path="/wallet" element={<WalletPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/help" element={<HelpPage />} />
                <Route path="/assistant" element={<AssistantPage />} />
                <Route path="/auth" element={<Navigate to="/" replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          }
        />
      </Routes>
      {!introComplete && (
        <OpeningSplashAnimation
          authReady={authReady}
          onComplete={handleIntroComplete}
        />
      )}
      <StayInGameModal
        open={communityPopupOpen}
        onClose={() => setCommunityPopupOpen(false)}
      />
    </>
  );
}

export default function App() {
  useEffect(() => {
    return installGlobalTapSound();
  }, []);

  if (!isFirebaseConfigured) {
    return (
      <ErrorBoundary>
        <BrowserRouter>
          <SetupGuidePage />
        </BrowserRouter>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <PlayerConfigProvider>
          <NotificationProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </NotificationProvider>
        </PlayerConfigProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
