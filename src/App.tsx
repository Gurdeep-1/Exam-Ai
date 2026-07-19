import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

// Pages
import { LoginPage }        from './pages/LoginPage';
import { InstructionsPage } from './pages/InstructionsPage';
import { AdminLayout }      from './pages/admin/AdminLayout';
import { Dashboard }        from './pages/admin/Dashboard';
import { ExamsPage }        from './pages/admin/Exams';
import { StudentsPage }     from './pages/admin/StudentsPage';
import { ProctorPage }      from './pages/admin/ProctorPage';
import { ResultsPage }      from './pages/admin/ResultsPage';
import { SettingsPage }     from './pages/admin/SettingsPage';
import { ExamPage }         from './pages/student/ExamPage';
import { ResultPage }       from './pages/student/ResultPage';
import { StudentDashboard } from './pages/student/StudentDashboard';
import { NotFoundPage }     from './pages/NotFoundPage';
import { HomePage }         from './pages/HomePage';


// Shared components
import { LoadingScreen }    from './components/shared/LoadingScreen';
import { ToastProvider }    from './components/shared/Toast';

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
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
