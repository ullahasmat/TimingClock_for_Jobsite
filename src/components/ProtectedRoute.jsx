import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function ProtectedRoute({ role, children }) {
  const { session, profile, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center text-sm text-gray-500">
        Loading…
      </div>
    )
  }

  if (!session) {
    return <Navigate to={role === 'hr' ? '/hr/login' : '/login'} replace />
  }

  if (!profile) {
    return (
      <div className="flex h-screen items-center justify-center px-6 text-center text-sm text-gray-500">
        Your account isn't linked to an employee profile yet. Ask HR to set one up.
      </div>
    )
  }

  if (role && profile.role !== role) {
    return <Navigate to={profile.role === 'hr' ? '/dashboard' : '/clock'} replace />
  }

  return children
}
