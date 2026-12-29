import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import FilesPage from './pages/FilesPage';
import SharedPage from './pages/SharedPage';
import RecentPage from './pages/RecentPage';
import TrashPage from './pages/TrashPage';
import ActivityPage from './pages/ActivityPage';
import SearchPage from './pages/SearchPage';
import AdminPage from './pages/AdminPage';

function AppLayout({ children }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  // Preload ONLYOFFICE DocsAPI script in background so documents open faster
  React.useEffect(() => {
    if (window.DocsAPI) return;
    const host = window.location.hostname || 'localhost';
    const scriptUrl = `http://${host}:8080/web-apps/apps/api/documents/api.js`;
    if (!document.querySelector(`script[src="${scriptUrl}"]`)) {
      const s = document.createElement('script');
      s.src = scriptUrl;
      s.async = true;
      document.body.appendChild(s);
    }
  }, []);

  return (
    <div className="min-h-screen h-screen flex bg-slate-50 overflow-hidden">
      <Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopBar onMenuClick={() => setMobileOpen(true)} />
        <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}

function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading Office Drive...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  return <AppLayout>{children}</AppLayout>;
}

export default function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
            <Route path="/files" element={<ProtectedRoute><FilesPage /></ProtectedRoute>} />
            <Route path="/files/:folderId" element={<ProtectedRoute><FilesPage /></ProtectedRoute>} />
            <Route path="/shared" element={<ProtectedRoute><SharedPage /></ProtectedRoute>} />
            <Route path="/recent" element={<ProtectedRoute><RecentPage /></ProtectedRoute>} />
            <Route path="/activity" element={<ProtectedRoute><ActivityPage /></ProtectedRoute>} />
            <Route path="/trash" element={<ProtectedRoute><TrashPage /></ProtectedRoute>} />
            <Route path="/search" element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute adminOnly><AdminPage /></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </SocketProvider>
    </AuthProvider>
  );
}
