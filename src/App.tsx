import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

import { HomePage } from './pages/HomePage';
import { LoadingScreen } from './components/shared/LoadingScreen';
import { ToastProvider } from './components/shared/Toast';

const LoginPage = lazy(() => import('./pages/LoginPage').then(m => ({ default: m.LoginPage })));
const InstructionsPage = lazy(() => import('./pages/InstructionsPage').then(m => ({ default: m.InstructionsPage })));
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout').then(m => ({ default: m.AdminLayout })));
const Dashboard = lazy(() => import('./pages/admin/Dashboard').then(m => ({ default: m.Dashboard })));
const ExamsPage = lazy(() => import('./pages/admin/Exams').then(m => ({ default: m.ExamsPage })));
const StudentsPage = lazy(() => import('./pages/admin/StudentsPage').then(m => ({ default: m.StudentsPage })));
const ProctorPage = lazy(() => import('./pages/admin/ProctorPage').then(m => ({ default: m.ProctorPage })));
const ResultsPage = lazy(() => import('./pages/admin/ResultsPage').then(m => ({ default: m.ResultsPage })));
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage').then(m => ({ default: m.SettingsPage })));
const ExamPage = lazy(() => import('./pages/student/ExamPage').then(m => ({ default: m.ExamPage })));
const ResultPage = lazy(() => import('./pages/student/ResultPage').then(m => ({ default: m.ResultPage })));
const PracticePage = lazy(() => import('./pages/student/PracticePage').then(m => ({ default: m.PracticePage })));
const StudentDashboard = lazy(() => import('./pages/student/StudentDashboard').then(m => ({ default: m.StudentDashboard })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then(m => ({ default: m.NotFoundPage })));

function ProtectedRoute({ children, roles }: { children: React.ReactNode; roles?: string[] }) {
  const { isAuthenticated, isLoading, user } = useAuth();
  if (isLoading) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (roles && user && !roles.includes(user.role)) return <Navigate to="/unauthorized" replace />;
  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading, user } = useAuth();
  if (isLoading) return <LoadingScreen />;
  if (isAuthenticated) {
    return <Navigate to={user?.role === 'student' ? '/student' : '/admin'} replace />;
  }
  return <>{children}</>;
}


function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />

      {/* Student */}
      <Route path="/student" element={
        <ProtectedRoute roles={['student']}><StudentDashboard /></ProtectedRoute>
      }/>
      <Route path="/student/practice" element={<ProtectedRoute roles={['student']}><PracticePage /></ProtectedRoute>} />
      <Route path="/student/daily" element={<ProtectedRoute roles={['student']}><PracticePage daily /></ProtectedRoute>} />
      <Route path="/instructions" element={
        <ProtectedRoute roles={['student']}><InstructionsPage /></ProtectedRoute>
      }/>
      <Route path="/exam/:examId" element={
        <ProtectedRoute roles={['student']}><ExamPage /></ProtectedRoute>
      }/>
      <Route path="/result/:attemptId" element={
        <ProtectedRoute roles={['student']}><ResultPage /></ProtectedRoute>
      }/>

      {/* Admin */}

      <Route path="/admin" element={
        <ProtectedRoute roles={['admin','superadmin']}><AdminLayout /></ProtectedRoute>
      }>
        <Route index            element={<Dashboard />} />
        <Route path="exams"     element={<ExamsPage />} />
        <Route path="students"  element={<StudentsPage />} />
        <Route path="proctor"   element={<ProctorPage />} />
        <Route path="results"   element={<ResultsPage />} />
        <Route path="settings"  element={<SettingsPage />} />
      </Route>

      {/* Fallback */}
      <Route path="/unauthorized" element={<NotFoundPage message="You don't have permission to access this page." />} />
      <Route path="*"             element={<NotFoundPage />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Suspense fallback={<LoadingScreen />}>
            <AppRoutes />
          </Suspense>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
