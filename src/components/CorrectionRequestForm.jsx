import { useMemo, useState } from 'react'
import { IconSend, IconX } from '@tabler/icons-react'
import { supabase } from '../lib/supabaseClient'
import { formatDuration, fromDatetimeLocal, toDatetimeLocal } from '../lib/time'

/**
 * Lets an employee ask for a punch to be fixed, with a required reason.
 *
 * Pass a `punch` to correct an existing one, or omit it to report a shift that was
 * never clocked in at all — approving HR creates the punch in that case.
 */
export default function CorrectionRequestForm({ punch, employeeId, onCancel, onSubmitted }) {
  const isNewPunch = !punch
  const [clockIn, setClockIn] = useState(toDatetimeLocal(punch?.clock_in) || '')
  const [clockOut, setClockOut] = useState(toDatetimeLocal(punch?.clock_out) || '')
  const [breakMinutes, setBreakMinutes] = useState(punch?.break_minutes ?? 0)
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)

  const previewMinutes = useMemo(() => {
    if (!clockIn || !clockOut) return null
    const start = new Date(clockIn)
    const end = new Date(clockOut)
    return Math.max(0, (end - start) / 60000 - Number(breakMinutes || 0))
  }, [clockIn, clockOut, breakMinutes])

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)

    if (!reason.trim()) {
      setError('Please explain what happened.')
      return
    }
    if (isNewPunch && !clockIn) {
      setError('Enter the time your shift started.')
      return
    }
    if (clockIn && clockOut && new Date(clockOut) <= new Date(clockIn)) {
      setError('Clock out has to be after clock in.')
      return
    }

    setSubmitting(true)
    const { data, error: insertError } = await supabase
      .from('punch_corrections')
      .insert({
        employee_id: employeeId,
        punch_id: punch?.id ?? null,
        requested_clock_in: clockIn ? fromDatetimeLocal(clockIn) : null,
        requested_clock_out: clockOut ? fromDatetimeLocal(clockOut) : null,
        requested_break_minutes: Number(breakMinutes) || 0,
        reason: reason.trim(),
      })
      .select()
      .single()
    setSubmitting(false)

    if (insertError) {
      setError(insertError.message)
      return
    }
    onSubmitted?.(data)
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-3 space-y-3 rounded-lg border border-accent-200 bg-accent-50/50 p-4 dark:border-accent-900 dark:bg-accent-950/20"
    >
      <p className="text-sm font-medium">
        {isNewPunch ? 'Report a missed punch' : 'Request a correction'}
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="label">Clock in</label>
          <input
            type="datetime-local"
            className="input"
            value={clockIn}
            onChange={(e) => setClockIn(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Clock out</label>
          <input
            type="datetime-local"
            className="input"
            value={clockOut}
            onChange={(e) => setClockOut(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Break (min)</label>
          <input
            type="number"
            min="0"
            step="5"
            className="input tabular-nums"
            value={breakMinutes}
            onChange={(e) => setBreakMinutes(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="correctionReason">
          Why does this need fixing?
        </label>
        <textarea
          id="correctionReason"
          required
          rows={2}
          className="input"
          placeholder="Phone died before I could clock out."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>

      {previewMinutes != null && (
        <p className="text-xs text-gray-500">
          Requested shift total: <span className="font-medium">{formatDuration(previewMinutes)}</span>
        </p>
      )}

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button type="submit" disabled={submitting} className="btn-primary">
          <IconSend size={15} />
          {submitting ? 'Sending…' : 'Send request'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary">
          <IconX size={15} />
          Cancel
        </button>
      </div>
    </form>
  )
}
