import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { IconArrowLeft, IconClock, IconLayoutDashboard, IconUser } from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'

const VARIANTS = {
  employee: {
    title: 'Employee sign-in',
    blurb: 'Clock in, clock out, and check your hours.',
    icon: IconUser,
    home: '/clock',
    otherPath: '/hr/login',
    otherLabel: 'HR sign-in',
    wrongRole: 'That account is an HR account. Use the HR sign-in instead.',
  },
  hr: {
    title: 'HR sign-in',
    blurb: 'Manage your team, timesheets, and job sites.',
    icon: IconLayoutDashboard,
    home: '/dashboard',
    otherPath: '/login',
    otherLabel: 'Employee sign-in',
    wrongRole: 'That account is an employee account. Use the employee sign-in instead.',
  },
}

/**
 * One component, two separate doors. Supabase has a single user pool, so the split is
 * enforced after authentication: sign in, check the role on the profile, and sign back
 * out if it doesn't match the door they came through.
 */
export default function Login({ expectedRole = 'employee' }) {
  const { session, profile, signIn, signOut, loading } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const variant = VARIANTS[expectedRole]
  const Icon = variant.icon

  if (!loading && session && profile) {
    return <Navigate to={profile.role === 'hr' ? '/dashboard' : '/clock'} replace />
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    const { data, error: signInError } = await signIn(email, password)
    if (signInError) {
      setSubmitting(false)
      setError(signInError.message)
      return
    }

    // Read the role directly rather than waiting for AuthContext to catch up, so the
    // wrong-door case never briefly lands someone inside the app.
    const { data: profileRow } = await supabase
      .from('employees')
      .select('role')
      .eq('user_id', data.user.id)
      .maybeSingle()

    if (profileRow?.role !== expectedRole) {
      await signOut()
      setSubmitting(false)
      setError(profileRow ? variant.wrongRole : 'That account has no profile yet. Ask HR to set one up.')
      return
    }

    setSubmitting(false)
    navigate(variant.home)
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-2 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-600 text-white">
            <IconClock size={22} />
          </div>
          <h1 className="text-xl font-semibold">{variant.title}</h1>
          <p className="text-sm text-gray-500">{variant.blurb}</p>
        </div>

        <div className="card p-6">
          <div className="mb-5 flex items-center gap-2 rounded-lg bg-gray-100 px-3 py-2 text-sm font-medium dark:bg-gray-800">
            <Icon size={16} className="text-accent-600" />
            {variant.title}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
                {error}
              </p>
            )}

            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="mt-4 text-center text-sm text-gray-500">
            <Link to="/forgot-password" className="font-medium text-accent-600 hover:underline">
              Forgot password?
            </Link>
          </p>

          <p className="mt-3 border-t border-gray-200 pt-4 text-center text-sm text-gray-500 dark:border-gray-700">
            Don't have an account?{' '}
            <Link to="/signup" className="font-medium text-accent-600 hover:underline">
              Sign up
            </Link>
          </p>
        </div>

        <p className="mt-6 text-center text-sm text-gray-500">
          <Link to={variant.otherPath} className="font-medium text-accent-600 hover:underline">
            {variant.otherLabel} →
          </Link>
        </p>

        <p className="mt-4 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-gray-200"
          >
            <IconArrowLeft size={16} />
            Back to home
          </Link>
        </p>
      </div>
    </div>
  )
}
