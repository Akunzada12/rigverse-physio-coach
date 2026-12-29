import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Protected from './components/Protected.jsx';
import { Spinner } from './components/ui.jsx';
import { useAuth } from './context/AuthContext.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import PatientDetail from './pages/PatientDetail.jsx';
import PatientHome from './pages/PatientHome.jsx';
import PlanEditor from './pages/PlanEditor.jsx';
import Privacy from './pages/Privacy.jsx';
import Progress from './pages/Progress.jsx';
import Register from './pages/Register.jsx';
import Settings from './pages/Settings.jsx';
import TherapistHome from './pages/TherapistHome.jsx';

// the 3D scene and the pose model are large: they are only loaded when someone opens a page that needs them
const Session = lazy(() => import('./pages/Session.jsx'));
const ExerciseLibrary = lazy(() => import('./pages/ExerciseLibrary.jsx'));
const ExerciseDetail = lazy(() => import('./pages/ExerciseDetail.jsx'));
const Studio = lazy(() => import('./pages/Studio.jsx'));
const Research = lazy(() => import('./pages/Research.jsx'));
const RecordReference = lazy(() => import('./pages/RecordReference.jsx'));

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Landing />;
  return user.role === 'therapist' ? <TherapistHome /> : <PatientHome />;
}

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/session/:planId" element={<Protected role="patient"><Session /></Protected>} />
          <Route path="/studio" element={<Protected><Studio /></Protected>} />
          <Route path="/research" element={<Protected role="therapist"><Research /></Protected>} />
          <Route path="/progress" element={<Protected role="patient"><Progress /></Protected>} />
          <Route path="/settings" element={<Protected><Settings /></Protected>} />
          <Route path="/privacy" element={<Protected><Privacy /></Protected>} />
          <Route path="/patients/:patientId" element={<Protected role="therapist"><PatientDetail /></Protected>} />
          <Route path="/patients/:patientId/plan" element={<Protected role="therapist"><PlanEditor /></Protected>} />
          <Route path="/exercises" element={<Protected role="therapist"><ExerciseLibrary /></Protected>} />
          <Route path="/exercises/:id" element={<Protected role="therapist"><ExerciseDetail /></Protected>} />
          <Route path="/exercises/:id/record" element={<Protected role="therapist"><RecordReference /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
