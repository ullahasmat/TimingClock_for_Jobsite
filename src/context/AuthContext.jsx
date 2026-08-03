import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabaseClient'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [organization, setOrganization] = useState(null)
  const [loading, setLoading] = useState(true)

  const loadProfile = useCallback(async (userId) => {
    if (!userId) {
      setProfile(null)
      setOrganization(null)
      return
    }
    const { data, error } = await supabase
      .from('employees')
      .select('id, user_id, org_id, name, department, hourly_rate, role, active, organizations (id, name)')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) {
      console.error('Failed to load employee profile', error)
      setProfile(null)
      setOrganization(null)
      return
    }
    setProfile(data)
    setOrganization(data?.organizations ?? null)
  }, [])

  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (!mounted) return
      setSession(currentSession)
      loadProfile(currentSession?.user?.id).finally(() => setLoading(false))
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      loadProfile(newSession?.user?.id)
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [loadProfile])

  const signIn = useCallback(async (email, password) => {
    return supabase.auth.signInWithPassword({ email, password })
  }, [])

  // The employees row is created by the on_auth_user_created trigger. Note that
  // org_name here is only a *label* for a brand-new business — it can never be used to
  // join an existing one. Joining an existing business requires an invitation code (or an
  // emailed invitation), and the org and role come off that row (see 0004_invite_codes_and_hr.sql).
  const signUp = useCallback(
    async (email, password, { name, department, orgName, inviteCode } = {}) => {
      return supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            name,
            department: department || null,
            org_name: orgName || null,
            invite_code: inviteCode || null,
          },
          emailRedirectTo: `${window.location.origin}/login`,
        },
      })
    },
    []
  )

  // Confirms a brand-new account with the numeric code from the signup email instead of
  // the emailed link. The link carries whatever Site URL the project is configured with —
  // which is localhost on a fresh project — so it strands anyone signing up on the
  // deployed site. A code typed here is origin-independent and works from anywhere.
  // On success Supabase returns a session, so the person is signed in immediately.
  const verifySignupCode = useCallback(async (email, token) => {
    return supabase.auth.verifyOtp({ email, token, type: 'signup' })
  }, [])

  // Sends a fresh signup code — the previous one may have expired or never arrived.
  const resendSignupCode = useCallback(async (email) => {
    return supabase.auth.resend({ type: 'signup', email })
  }, [])

  // Resolves a code to the business it joins, so signup can confirm before submitting.
  const lookupInviteCode = useCallback(async (code) => {
    const { data, error } = await supabase.rpc('check_invite_code', { code })
    if (error) return { invite: null, error }
    return { invite: data?.[0] ?? null, error: null }
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  const sendPasswordReset = useCallback(async (email) => {
    return supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    })
  }, [])

  const refreshProfile = useCallback(() => loadProfile(session?.user?.id), [loadProfile, session])

  const value = {
    session,
    user: session?.user ?? null,
    profile,
    organization,
    orgId: profile?.org_id ?? null,
    role: profile?.role ?? null,
    loading,
    signIn,
    signUp,
    verifySignupCode,
    resendSignupCode,
    lookupInviteCode,
    signOut,
    sendPasswordReset,
    refreshProfile,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
