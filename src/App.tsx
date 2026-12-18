import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { isFirebaseConfigured } from './lib/firebase';
import { installGlobalTapSound } from './lib/soundEffects';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { NotificationProvider } from './hooks/useNotifications';
import { PlayerConfigProvider } from './hooks/usePlayerConfig';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { OpeningSplashAnimation } from './components/OpeningSplashAnimation';
import { LobbyPage } from './pages/LobbyPage';
import { AuthPage } from './pages/AuthPage';

const SetupGuidePage = lazy(() =>
  import('./pages/SetupGuidePage').then((m) => ({ default: m.SetupGuidePage })),
);
const BrowseCategoryPage = lazy(() =>
  import('./pages/BrowseCategoryPage').then((m) => ({ default: m.BrowseCategoryPage })),
);
const TournamentListPage = lazy(() =>
  import('./pages/TournamentListPage').then((m) => ({ default: m.TournamentListPage })),
);
const TournamentDetailPage = lazy(() =>
  import('./pages/TournamentDetailPage').then((m) => ({ default: m.TournamentDetailPage })),
);
const MyMatchesPage = lazy(() =>
  import('./pages/MyMatchesPage').then((m) => ({ default: m.MyMatchesPage })),
);
const LeaderboardPage = lazy(() =>
  import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })),
);
const PayoutsPage = lazy(() =>
  import('./pages/PayoutsPage').then((m) => ({ default: m.PayoutsPage })),
);
const WalletPage = lazy(() =>
  import('./pages/WalletPage').then((m) => ({ default: m.WalletPage })),
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const AssistantPage = lazy(() =>
  import('./pages/AssistantPage').then((m) => ({ default: m.AssistantPage })),
);
const TermsPage = lazy(() =>
  import('./pages/TermsPage').then((m) => ({ default: m.TermsPage })),
);

function RouteFallback() {
  return (
    <div className="py-20 flex justify-center">
      <Loader2 className="w-6 h-6 text-[#C6FF2E] animate-spin" aria-label="Loading page" />
    </div>
  );
}

function AppRoutes() {
  const { user, authReady } = useAuth();
  const [introComplete, setIntroComplete] = useState(false);

  const mainContent = !authReady ? null : !user ? (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/setup" element={<SetupGuidePage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="*" element={<AuthPage />} />
      </Routes>
    </Suspense>
  ) : null;

  if (!authReady || !user) {
    return (
      <>
        {mainContent}
        {!introComplete && (
          <OpeningSplashAnimation
            authReady={authReady}
            onComplete={() => setIntroComplete(true)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <Routes>
        <Route
          path="/setup"
          element={
            <Suspense fallback={<RouteFallback />}>
              <SetupGuidePage />
            </Suspense>
          }
        />
        <Route
          path="*"
          element={
            <Layout>
              <Suspense fallback={<RouteFallback />}>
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
                  <Route path="/assistant" element={<AssistantPage />} />
                  <Route path="/auth" element={<Navigate to="/" replace />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </Layout>
          }
        />
      </Routes>
      {!introComplete && (
        <OpeningSplashAnimation
          authReady={authReady}
          onComplete={() => setIntroComplete(true)}
        />
      )}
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
