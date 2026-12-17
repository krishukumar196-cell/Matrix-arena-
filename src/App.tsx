import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { isFirebaseConfigured } from './lib/firebase';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { NotificationProvider } from './hooks/useNotifications';
import { PlayerConfigProvider, usePlayerConfig } from './hooks/usePlayerConfig';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ArenaEmblem } from './components/ArenaEmblem';
import { SetupGuidePage } from './pages/SetupGuidePage';
import { LobbyPage } from './pages/LobbyPage';
import { BrowseCategoryPage } from './pages/BrowseCategoryPage';
import { TournamentListPage } from './pages/TournamentListPage';
import { TournamentDetailPage } from './pages/TournamentDetailPage';
import { MyMatchesPage } from './pages/MyMatchesPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { PayoutsPage } from './pages/PayoutsPage';
import { AuthPage } from './pages/AuthPage';
import { ProfilePage } from './pages/ProfilePage';
import { WalletPage } from './pages/WalletPage';
import { AssistantPage } from './pages/AssistantPage';
import { NotificationsPage } from './pages/NotificationsPage';

function AppRoutes() {
  const { user, authReady } = useAuth();
  const { customization } = usePlayerConfig();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#000000] flex flex-col items-center justify-center gap-5 px-4">
        <ArenaEmblem size="xl" loading />
        <div className="text-center space-y-1">
          <div className="font-display text-xl font-bold tracking-[0.22em] text-[#C6FF2E]">
            {customization.appName}
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
            {customization.appTagline}
          </p>
        </div>
        <Loader2 className="w-5 h-5 text-[#C6FF2E] animate-spin" aria-label="Loading Matrix Arena" />
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/setup" element={<SetupGuidePage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="*" element={<AuthPage />} />
      </Routes>
    );
  }

  return (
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
              <Route path="/assistant" element={<AssistantPage />} />
              <Route path="/auth" element={<Navigate to="/" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        }
      />
    </Routes>
  );
}

export default function App() {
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
