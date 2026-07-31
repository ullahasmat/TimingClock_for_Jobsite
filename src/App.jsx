import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import Landing from './pages/Landing'
import Login from './pages/Login'
import Signup from './pages/Signup'
import ForgotPassword from './pages/ForgotPassword'
import EmployeeClock from './pages/EmployeeClock'
import Timecard from './pages/Timecard'
import HrDashboard from './pages/HrDashboard'
import PunchDetail from './pages/PunchDetail'
import Team from './pages/Team'
import JobSites from './pages/JobSites'
import Corrections from './pages/Corrections'

function RoleHome() {
  const { profile, loading } = useAuth()
  if (loading) return null
  if (!profile) return <Navigate to="/login" replace />
  return <Navigate to={profile.role === 'hr' ? '/dashboard' : '/clock'} replace />
}

export default function App() {
  return (
    <Routes>
      {/* Two separate doors. Each rejects the other role's accounts. */}
      <Route path="/login" element={<Login expectedRole="employee" />} />
      <Route path="/hr/login" element={<Login expectedRole="hr" />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />

      {/* "/" is the public marketing site; "/app" is the signed-in entry point that
          drops each role on its own home screen. */}
      <Route path="/" element={<Landing />} />
      <Route path="/app" element={<RoleHome />} />

      {/* HR administers people and timesheets rather than punching a clock, so both
          of these are employee-only and HR gets bounced to the dashboard. */}
      <Route
        path="/clock"
        element={
          <ProtectedRoute role="employee">
            <Layout>
              <EmployeeClock />
            </Layout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/timecard"
        element={
          <ProtectedRoute role="employee">
            <Layout>
              <Timecard />
            </Layout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute role="hr">
            <Layout>
              <HrDashboard />
            </Layout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/dashboard/employee/:employeeId"
        element={
          <ProtectedRoute role="hr">
            <Layout>
              <PunchDetail />
            </Layout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/team"
        element={
          <ProtectedRoute role="hr">
            <Layout>
              <Team />
            </Layout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/requests"
        element={
          <ProtectedRoute role="hr">
            <Layout>
              <Corrections />
            </Layout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/sites"
        element={
          <ProtectedRoute role="hr">
            <Layout>
              <JobSites />
            </Layout>
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
