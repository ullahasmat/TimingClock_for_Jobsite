import { useState } from 'react'
import { Link } from 'react-router-dom'
import { IconArrowLeft, IconClock } from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'

export default function ForgotPassword() {
  const { sendPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)

  async function handleSubmit(e) {
    e.preventDefault()
    setStatus('sending')
    setError(null)
    const { error: resetError } = await sendPasswordReset(email)
    if (resetError) {
      setError(resetError.message)
      setStatus('idle')
      return
    }
    setStatus('sent')
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-2 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-600 text-white">
            <IconClock size={22} />
          </div>
          <h1 className="text-xl font-semibold">Reset your password</h1>
          <p className="text-sm text-gray-500">We'll email you a link to choose a new password.</p>
        </div>

        <div className="card p-6">
          {status === 'sent' ? (
            <p className="rounded-lg bg-accent-50 px-3 py-3 text-sm text-accent-800 dark:bg-accent-900/30 dark:text-accent-300">
              If an account exists for {email}, a reset link is on its way.
            </p>
          ) : (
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

              {error && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
                  {error}
                </p>
              )}

              <button type="submit" disabled={status === 'sending'} className="btn-primary w-full">
                {status === 'sending' ? 'Sending…' : 'Send reset link'}
              </button>
            </form>
          )}

          <Link
            to="/login"
            className="mt-4 flex items-center justify-center gap-1.5 text-sm font-medium text-accent-600 hover:underline"
          >
            <IconArrowLeft size={15} />
            Back to sign in
          </Link>
        </div>
      </div>
    </div>
  )
}
