import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import ToastContainer from './components/ToastContainer';
import ThemeToggle from './components/ThemeToggle';
import PWAInstallBanner from './components/PWAInstallBanner';
import NetworkStatusBanner from './components/NetworkStatusBanner';
import VideoSplashScreen from './components/VideoSplashScreen';

const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const SuperAdminDashboard = lazy(() => import('./pages/SuperAdminDashboard'));
const OwnerDashboard = lazy(() => import('./pages/OwnerDashboard'));
const PublicAuctionView = lazy(() => import('./pages/PublicAuctionView'));
const AdminAuctionConsole = lazy(() => import('./pages/AdminAuctionConsole'));
const AuctioneerDashboard = lazy(() => import('./pages/AuctioneerDashboard'));
const PlayerRegistrationPage = lazy(() => import('./pages/PlayerRegistrationPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'));
const TermsPage = lazy(() => import('./pages/TermsPage'));
const DownloadPage = lazy(() => import('./pages/DownloadPage'));
const GalleryPage = lazy(() => import('./pages/GalleryPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

const PageLoader = () => (
  <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-[#0b1120] text-slate-600 dark:text-slate-300">
    <img src="/logo.png" alt="Dab Cric Auction" className="w-12 h-12 rounded-2xl object-contain animate-pulse" />
    <div className="flex items-center gap-2 text-xs font-extrabold tracking-wide uppercase">
      <span className="w-2 h-2 rounded-full bg-blue-600 animate-ping" />
      <span>Loading...</span>
    </div>
  </div>
);

function App() {
  return (
    <ThemeProvider>
      <Router>
        <AuthProvider>
          <div className="min-h-screen bg-slate-50 dark:bg-[#0b1120] text-slate-900 dark:text-slate-100 font-sans selection:bg-blue-500/20 antialiased transition-colors duration-200">
            <VideoSplashScreen />
            <NetworkStatusBanner />
            <ToastContainer />
            <PWAInstallBanner />
            <ThemeToggle />
          <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/download" element={<DownloadPage />} />
            <Route path="/gallery" element={<GalleryPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/signup" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />

            <Route path="/profile" element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            } />

            <Route path="/admin" element={
              <ProtectedRoute role="superadmin">
                <SuperAdminDashboard />
              </ProtectedRoute>
            } />

            <Route path="/auctioneer/dashboard" element={
              <ProtectedRoute role="auctioneer">
                <AuctioneerDashboard />
              </ProtectedRoute>
            } />

            <Route path="/admin/console/:tournamentId" element={
              <ProtectedRoute role={['superadmin', 'auctioneer', 'viewer']}>
                <AdminAuctionConsole />
              </ProtectedRoute>
            } />

            <Route path="/owner/dashboard" element={
              <ProtectedRoute role="team_owner">
                <OwnerDashboard />
              </ProtectedRoute>
            } />

            <Route path="/auction/:tournamentId" element={<PublicAuctionView />} />
            <Route path="/spectator/:tournamentId" element={<PublicAuctionView />} />
            <Route path="/register-player/:tournamentId" element={<PlayerRegistrationPage />} />
            <Route path="/player-form/:tournamentId" element={<PlayerRegistrationPage />} />

            {/* 404 Page Not Found Routes */}
            <Route path="/404" element={<NotFoundPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </Suspense>
        </div>
      </AuthProvider>
    </Router>
    </ThemeProvider>
  );
}

export default App;
