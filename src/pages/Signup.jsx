import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { IconArrowLeft, IconBuildingStore, IconCheck, IconClock, IconTicket } from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'

const ROLE_LABELS = { employee: 'Employee', hr: 'HR' }

// Supabase sends a 6-digit code by default, but the length is a project setting and can
// be as short as 4. Accept the whole range rather than hard-coding one length, so the
// form never rejects a code the email actually contains.
const CODE_PATTERN = /^\d{4,10}$/

// supabase-js falls back to JSON.stringify when an error response carries no message, so
// a bare server failure surfaces as the literal string "{}" — which tells the person
// nothing and looks like a bug in the form. Anything unreadable gets pointed at the logs.
function readableAuthError(raw) {
  const message = typeof raw === 'string' ? raw.trim() : ''
  if (!message || message === '{}') {
    return 'The server rejected the request without saying why. Check the Supabase auth logs (Dashboard → Logs → Auth) for the matching entry.'
  }
  if (/database error/i.test(message)) {
    return `${message}. This is a database-side failure, not a problem with what you typed — check the Supabase auth logs.`
  }
  return message
}

export default function Signup() {
  const { session, profile, signUp, verifySignupCode, resendSignupCode, lookupInviteCode, loading } =
    useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  // Joining is the default and the overwhelmingly common case; starting a business is
  // the deliberate exception, so it must be picked rather than fallen into.
  const [mode, setMode] = useState('join') // join | create
  const [inviteCode, setInviteCode] = useState(searchParams.get('code') ?? '')
  const [invite, setInvite] = useState(null)
  const [codeState, setCodeState] = useState('idle') // idle | checking | valid | invalid
  const [name, setName] = useState('')
  const [orgName, setOrgName] = useState('')
  const [department, setDepartment] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [resendState, setResendState] = useState('idle') // idle | sending | sent

  // Resolve the code as it's typed so the person sees which business they're joining
  // before they commit — and so a typo is caught here rather than inside the trigger.
  useEffect(() => {
    const code = inviteCode.trim()
    if (!code) {
      setInvite(null)
      setCodeState('idle')
      return
    }
    setCodeState('checking')
    const timer = setTimeout(async () => {
      const { invite: found } = await lookupInviteCode(code)
      setInvite(found)
      setCodeState(found ? 'valid' : 'invalid')
      if (found?.invitee_name) setName((prev) => prev || found.invitee_name)
    }, 350)
    return () => clearTimeout(timer)
  }, [inviteCode, lookupInviteCode])

  if (!loading && session && profile) {
    return <Navigate to={profile.role === 'hr' ? '/dashboard' : '/clock'} replace />
  }

  const joining = mode === 'join'

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)

    if (joining) {
      if (!inviteCode.trim()) {
        setError('Enter the invitation code your HR gave you.')
        return
      }
      if (codeState !== 'valid') {
        setError('That invitation code is not valid or has already been used.')
        return
      }
    } else if (!orgName.trim()) {
      setError('Enter a name for your business.')
      return
    }

    setStatus('submitting')
    const { data, error: signUpError } = await signUp(email, password, {
      name,
      department,
      orgName: joining ? null : orgName.trim(),
      inviteCode: joining ? inviteCode.trim() : null,
    })
    if (signUpError) {
      setError(readableAuthError(signUpError.message))
      setStatus('idle')
      return
    }
    // With "Confirm email" off — the configuration this app expects — Supabase returns a
    // session right here and nobody ever sees the code step. That's deliberate: the invite
    // code is the real gate on joining a business, and the built-in mailer can't reliably
    // deliver to anyone outside the project team anyway. The code step below is the
    // fallback for projects that do turn confirmation on.
    if (data.session) {
      navigate('/app')
      return
    }
    setStatus('confirm')
  }

  async function handleVerify(e) {
    e.preventDefault()
    setError(null)

    const token = code.trim()
    if (!CODE_PATTERN.test(token)) {
      setError('Enter the numeric code from the email — digits only.')
      return
    }

    setVerifying(true)
    const { error: verifyError } = await verifySignupCode(email, token)
    setVerifying(false)
    if (verifyError) {
      setError(
        verifyError.message?.toLowerCase().includes('expired')
          ? 'That code has expired. Send a new one and try again.'
          : "That code isn't right. Check the email and try again."
      )
      return
    }

    // Verification signs the person in, so hand off to the role router rather than
    // sending them back to a login form they no longer need.
    navigate('/app')
  }

  // Supabase reports a refused resend as an ordinary error, and the raw message is easy to
  // mistake for "nothing happened" — the rate limit in particular, which is hit constantly
  // because the built-in mailer only allows a couple of messages an hour per project.
  async function handleResend() {
    setError(null)
    setResendState('sending')
    const { error: resendError } = await resendSignupCode(email)
    if (resendError) {
      const raw = resendError.message ?? ''
      const seconds = raw.match(/after (\d+) seconds/)?.[1]
      if (seconds) {
        setError(`Too soon — wait ${seconds} more seconds before asking for another code.`)
      } else if (/rate limit/i.test(raw)) {
        setError(
          'The project has sent its hourly limit of emails. Wait an hour, or set up custom SMTP in Supabase so sending is not throttled.'
        )
      } else if (/already (been )?(confirmed|registered)/i.test(raw)) {
        setError('This address is already confirmed — sign in instead, no code needed.')
      } else {
        setError(readableAuthError(raw))
      }
      setResendState('idle')
      return
    }
    setResendState('sent')
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-2 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-600 text-white">
            <IconClock size={22} />
          </div>
          <h1 className="text-xl font-semibold">Create your account</h1>
          <p className="text-sm text-gray-500">
            {joining
              ? 'Enter the code your HR gave you to join your team.'
              : 'Set up a new business and run it as HR.'}
          </p>
        </div>

        <div className="card p-6">
          {status === 'confirm' ? (
            <form onSubmit={handleVerify} className="space-y-4">
              <p className="rounded-lg bg-accent-50 px-3 py-3 text-sm text-accent-800 dark:bg-accent-900/30 dark:text-accent-300">
                We sent a confirmation code to <span className="font-medium">{email}</span>. Enter it
                below to finish setting up your account.
              </p>

              <div>
                <label className="label" htmlFor="code">
                  Confirmation code
                </label>
                <input
                  id="code"
                  type="text"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={10}
                  className="input text-center font-mono text-lg tracking-[0.4em]"
                  placeholder="000000"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                />
                <p className="mt-1 text-xs text-gray-400">
                  Digits only — paste it straight from the email.
                </p>
              </div>

              {error && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
                  {error}
                </p>
              )}

              <button type="submit" disabled={verifying} className="btn-primary w-full">
                {verifying ? 'Confirming…' : 'Confirm and continue'}
              </button>

              <p className="text-center text-xs text-gray-400">
                {resendState === 'sent' ? (
                  <>New code sent — check {email} again.</>
                ) : (
                  <>
                    Didn't get it?{' '}
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={resendState === 'sending'}
                      className="font-medium text-accent-600 hover:underline disabled:opacity-60"
                    >
                      {resendState === 'sending' ? 'Sending…' : 'Send a new code'}
                    </button>
                  </>
                )}
              </p>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
                <button
                  type="button"
                  onClick={() => setMode('join')}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-medium transition-colors ${
                    joining
                      ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white'
                      : 'text-gray-500'
                  }`}
                >
                  <IconTicket size={15} />
                  Join a team
                </button>
                <button
                  type="button"
                  onClick={() => setMode('create')}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-medium transition-colors ${
                    !joining
                      ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white'
                      : 'text-gray-500'
                  }`}
                >
                  <IconBuildingStore size={15} />
                  New business
                </button>
              </div>

              {joining && (
              <div>
                <label className="label" htmlFor="inviteCode">
                  Invitation code
                </label>
                <input
                  id="inviteCode"
                  type="text"
                  required
                  autoCapitalize="characters"
                  spellCheck={false}
                  className="input font-mono uppercase tracking-wider"
                  placeholder="ABCDE12345"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                />
                {codeState === 'checking' && (
                  <p className="mt-1 text-xs text-gray-400">Checking…</p>
                )}
                {codeState === 'valid' && (
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-accent-600 dark:text-accent-400">
                    <IconCheck size={13} />
                    Joining {invite.org_name} as {ROLE_LABELS[invite.invited_role] ?? invite.invited_role}
                  </p>
                )}
                {codeState === 'invalid' && (
                  <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                    Not a valid code, or it's already been used. Ask HR for a new one.
                  </p>
                )}
                {codeState === 'idle' && (
                  <p className="mt-1 text-xs text-gray-400">
                    No code? Ask HR to create one for you — you can't join a team without it.
                  </p>
                )}
              </div>
              )}

              <div>
                <label className="label" htmlFor="name">
                  Full name
                </label>
                <input
                  id="name"
                  type="text"
                  required
                  autoComplete="name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              {!joining && (
                <div>
                  <label className="label" htmlFor="orgName">
                    Business name
                  </label>
                  <input
                    id="orgName"
                    type="text"
                    required
                    autoComplete="organization"
                    className="input"
                    placeholder="Acme Landscaping"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                  />
                  <p className="mt-1 text-xs text-gray-400">
                    Creates a brand-new, empty business with you as its HR. Pick "Join a team"
                    instead if someone gave you a code.
                  </p>
                </div>
              )}

              <div>
                <label className="label" htmlFor="department">
                  Department <span className="font-normal text-gray-400">(optional)</span>
                </label>
                <input
                  id="department"
                  type="text"
                  autoComplete="organization-title"
                  className="input"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </div>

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
                  minLength={6}
                  autoComplete="new-password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <p className="mt-1 text-xs text-gray-400">At least 6 characters.</p>
              </div>

              {error && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
                  {error}
                </p>
              )}

              <button type="submit" disabled={status === 'submitting'} className="btn-primary w-full">
                {status === 'submitting' ? 'Creating account…' : 'Create account'}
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

        <p className="mt-6 text-center text-xs text-gray-400">
          Each business is fully separate — you'll only ever see your own team's data.
        </p>
      </div>
    </div>
  )
}
