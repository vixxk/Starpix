import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Templates from './pages/Templates';
import AIVideoTemplates from './pages/AIVideoTemplates';
import Categories from './pages/Categories';
import Campaigns from './pages/Campaigns';
import Purchases from './pages/Purchases';
import ReportsPage from './pages/Reports';
import UserReports from './pages/UserReports';
import UsersPage from './pages/Users';
import SubscriptionsPage from './pages/Subscriptions';
import Pricing from './pages/Pricing';
import AICredits from './pages/AICredits';
import { useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';

function ProtectedLayout() {
  const { admin, loading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setSidebarOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-paper-50 gap-3">
        <div className="w-9 h-9 border-[3px] border-ink border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-bold text-ink-mute tracking-wide uppercase">Authenticating Admin…</p>
      </div>
    );
  }

  if (!admin) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="flex min-h-screen bg-paper-50 items-start">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 px-[4vw] min-w-0 sm:px-6 lg:px-8 py-[4vw] sm:py-6 lg:py-8">
          <div className="max-w-[1440px] mx-auto min-w-0">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<ProtectedLayout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/templates" element={<Templates />} />
          <Route path="/ai-video-templates" element={<AIVideoTemplates />} />
          <Route path="/categories" element={<Categories />} />
          <Route path="/campaigns" element={<Campaigns />} />
          <Route path="/purchases" element={<Purchases />} />
          <Route path="/subscriptions" element={<SubscriptionsPage />} />
          <Route path="/user-reports" element={<UserReports />} />
          <Route path="/issues-feedbacks" element={<UserReports />} />
          <Route path="/issues" element={<UserReports />} />
          <Route path="/feedback" element={<UserReports />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/ai-credits" element={<AICredits />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ToastProvider>
  );
}