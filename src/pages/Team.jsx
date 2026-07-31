import { useCallback, useEffect, useState } from 'react'
import { IconCheck, IconCopy, IconTicket, IconTrash, IconUserPlus } from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import { formatDateShort } from '../lib/time'

const EMPTY_FORM = { email: '', name: '', department: '', role: 'employee', hourly_rate: '' }
const ROLE_LABELS = { employee: 'Employee', hr: 'HR' }

function signupLink(code) {
  return `${window.location.origin}/signup?code=${code}`
}

function CopyButton({ value, label = 'Copy' }) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard blocked (insecure origin, or permission denied) — the code is on screen anyway */
    }
  }

  return (
    <button type="button" onClick={handleCopy} className="btn-secondary !px-2 !py-1.5" title={label}>
      {copied ? <IconCheck size={15} className="text-accent-600" /> : <IconCopy size={15} />}
    </button>
  )
}

export default function Team() {
  const { profile, organization } = useAuth()
  const [members, setMembers] = useState([])
  const [invitations, setInvitations] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [lastCreated, setLastCreated] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)

  const loadData = useCallback(async () => {
    const [{ data: memberRows, error: memberError }, { data: inviteRows, error: inviteError }] =
      await Promise.all([
        supabase.from('employees').select('*').order('name'),
        supabase
          .from('invitations')
          .select('*')
          .is('accepted_at', null)
          .order('created_at', { ascending: false }),
      ])
    if (memberError) console.error(memberError)
    if (inviteError) console.error(inviteError)
    setMembers(memberRows ?? [])
    setInvitations(inviteRows ?? [])
  }, [])

  useEffect(() => {
    setLoading(true)
    loadData().finally(() => setLoading(false))
  }, [loadData])

  // The invitation row is written straight from here — no email or Edge Function in the
  // loop. The code it returns is the whole handoff: give it to the person and they type
  // it at signup. Role and pay rate are fixed on this row, so they can't be self-assigned.
  async function handleInvite(e) {
    e.preventDefault()
    setError(null)
    setLastCreated(null)
    setSubmitting(true)

    const { data, error: insertError } = await supabase
      .from('invitations')
      .insert({
        org_id: profile.org_id,
        email: form.email.trim().toLowerCase() || null,
        name: form.name.trim(),
        department: form.department.trim() || null,
        role: form.role,
        hourly_rate: Number(form.hourly_rate) || 0,
        invited_by: profile.id,
      })
      .select()
      .single()

    setSubmitting(false)
    if (insertError) {
      setError(
        insertError.code === '23505'
          ? 'That email already has a pending invitation.'
          : insertError.message
      )
      return
    }

    setLastCreated(data)
    setForm(EMPTY_FORM)
    loadData()
  }

  async function handleRevoke(id) {
    const { error: deleteError } = await supabase.from('invitations').delete().eq('id', id)
    if (deleteError) {
      setError(deleteError.message)
      return
    }
    setInvitations((prev) => prev.filter((i) => i.id !== id))
    setLastCreated((prev) => (prev?.id === id ? null : prev))
  }

  async function handleRoleChange(employeeId, role) {
    setMembers((prev) => prev.map((m) => (m.id === employeeId ? { ...m, role } : m)))
    const { error: updateError } = await supabase.from('employees').update({ role }).eq('id', employeeId)
    if (updateError) {
      setError(updateError.message)
      loadData()
    }
  }

  async function handleActiveToggle(employeeId, active) {
    setMembers((prev) => prev.map((m) => (m.id === employeeId ? { ...m, active } : m)))
    const { error: updateError } = await supabase
      .from('employees')
      .update({ active })
      .eq('id', employeeId)
    if (updateError) {
      setError(updateError.message)
      loadData()
    }
  }

  if (loading) return <div className="text-sm text-gray-500">Loading your team…</div>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold">Team</h1>
        <p className="text-sm text-gray-500">
          Create an invitation code for {organization?.name || 'your business'} and share it however
          you like — text, chat, or in person.
        </p>
      </div>

      {lastCreated && (
        <div className="card border-accent-300 p-5 dark:border-accent-800">
          <p className="text-sm font-semibold">
            Invitation code for {lastCreated.name || 'your new teammate'}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="rounded-lg bg-gray-100 px-4 py-2 font-mono text-xl font-semibold tracking-widest dark:bg-gray-800">
              {lastCreated.code}
            </code>
            <CopyButton value={lastCreated.code} label="Copy code" />
          </div>
          <p className="mt-3 text-xs text-gray-500">
            They enter this at sign-up, or open the link directly:
          </p>
          <div className="mt-1 flex items-center gap-2">
            <span className="truncate rounded-lg bg-gray-50 px-2 py-1 font-mono text-xs text-gray-500 dark:bg-gray-800/60">
              {signupLink(lastCreated.code)}
            </span>
            <CopyButton value={signupLink(lastCreated.code)} label="Copy link" />
          </div>
          <p className="mt-3 text-xs text-gray-400">
            Single use — it stops working the moment someone signs up with it.
          </p>
        </div>
      )}

      <div className="card p-6">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <IconUserPlus size={16} />
          Invite someone
        </h2>
        <form onSubmit={handleInvite} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="inviteName">
              Full name
            </label>
            <input
              id="inviteName"
              type="text"
              required
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="inviteEmail">
              Email <span className="font-normal text-gray-400">(optional)</span>
            </label>
            <input
              id="inviteEmail"
              type="email"
              className="input"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="inviteDept">
              Department <span className="font-normal text-gray-400">(optional)</span>
            </label>
            <input
              id="inviteDept"
              type="text"
              className="input"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="inviteRate">
                Rate / hr
              </label>
              <input
                id="inviteRate"
                type="number"
                min="0"
                step="0.25"
                className="input"
                placeholder="0.00"
                value={form.hourly_rate}
                onChange={(e) => setForm({ ...form, hourly_rate: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="inviteRole">
                Role
              </label>
              <select
                id="inviteRole"
                className="input"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                <option value="employee">Employee</option>
                <option value="hr">HR</option>
              </select>
            </div>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2 dark:bg-red-950/40 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="sm:col-span-2">
            <button type="submit" disabled={submitting} className="btn-primary">
              <IconTicket size={16} />
              {submitting ? 'Creating…' : 'Create invitation code'}
            </button>
            <p className="mt-2 text-xs text-gray-400">
              Email is only for your own records — no message is sent. Hand them the code and they
              sign up with whatever address they like.
            </p>
          </div>
        </form>
      </div>

      {invitations.length > 0 && (
        <div className="card overflow-hidden">
          <h2 className="border-b border-gray-100 px-4 py-3 text-sm font-semibold dark:border-gray-800">
            Unused codes
          </h2>
          <ul>
            {invitations.map((invite) => (
              <li
                key={invite.id}
                className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 last:border-0 dark:border-gray-800"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{invite.name || invite.email || 'Unnamed'}</p>
                  <p className="truncate text-xs text-gray-500">
                    {ROLE_LABELS[invite.role] ?? invite.role} · created{' '}
                    {formatDateShort(invite.created_at)}
                    {invite.email && ` · ${invite.email}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <code className="rounded bg-gray-100 px-2 py-1 font-mono text-sm tracking-wider dark:bg-gray-800">
                    {invite.code}
                  </code>
                  <CopyButton value={invite.code} label="Copy code" />
                  <button
                    type="button"
                    onClick={() => handleRevoke(invite.id)}
                    className="btn-secondary !px-2 !py-1.5"
                    title="Revoke code"
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-400 dark:border-gray-800">
              <th className="px-4 py-3 font-medium">Member</th>
              <th className="px-3 py-3 font-medium">Role</th>
              <th className="px-4 py-3 text-right font-medium">Active</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => {
              const isSelf = member.id === profile?.id
              return (
                <tr key={member.id} className="border-b border-gray-100 last:border-0 dark:border-gray-800">
                  <td className="px-4 py-3">
                    <p className="font-medium">
                      {member.name}
                      {isSelf && <span className="ml-1.5 text-xs font-normal text-gray-400">(you)</span>}
                    </p>
                    {member.department && <p className="text-xs text-gray-500">{member.department}</p>}
                  </td>
                  <td className="px-3 py-3">
                    <select
                      className="input !py-1"
                      value={member.role}
                      disabled={isSelf}
                      title={isSelf ? "You can't change your own role" : undefined}
                      onChange={(e) => handleRoleChange(member.id, e.target.value)}
                    >
                      <option value="employee">Employee</option>
                      <option value="hr">HR</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-accent-600"
                      checked={member.active}
                      disabled={isSelf}
                      onChange={(e) => handleActiveToggle(member.id, e.target.checked)}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
