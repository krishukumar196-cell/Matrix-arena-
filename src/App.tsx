import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { isFirebaseConfigured } from './lib/firebase';
import { AuthProvider } from './hooks/useAuth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { SetupGuidePage } from './pages/SetupGuidePage';
import { LobbyPage } from './pages/LobbyPage';
import { TournamentDetailPage } from './pages/TournamentDetailPage';
import { MyMatchesPage } from './pages/MyMatchesPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { PayoutsPage } from './pages/PayoutsPage';
import { AuthPage } from './pages/AuthPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPage } from './pages/AdminPage';
import { WalletPage } from './pages/WalletPage';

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
        <BrowserRouter>
          <Routes>
            <Route path="/setup" element={<SetupGuidePage />} />
            <Route
              path="*"
              element={
                <Layout>
                  <Routes>
                    <Route path="/" element={<LobbyPage />} />
                    <Route path="/tournaments/:tournamentId" element={<TournamentDetailPage />} />
                    <Route path="/matches" element={<MyMatchesPage />} />
                    <Route path="/leaderboard" element={<LeaderboardPage />} />
                    <Route path="/payouts" element={<PayoutsPage />} />
                    <Route path="/wallet" element={<WalletPage />} />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/auth" element={<AuthPage />} />
                    <Route path="/admin" element={<AdminPage />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Layout>
              }
            />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
