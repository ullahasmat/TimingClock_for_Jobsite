import { useCallback, useEffect, useMemo, useState } from 'react'
import { IconCheck, IconClockExclamation, IconX } from '@tabler/icons-react'
import { supabase } from '../lib/supabaseClient'
import { formatDateTime, formatDuration, formatTime } from '../lib/time'

function requestedMinutes(request) {
  if (!request.requested_clock_in || !request.requested_clock_out) return null
  const start = new Date(request.requested_clock_in)
  const end = new Date(request.requested_clock_out)
  return Math.max(0, (end - start) / 60000 - (request.requested_break_minutes || 0))
}

export default function Corrections() {
  const [requests, setRequests] = useState([])
  const [employees, setEmployees] = useState([])
  const [punches, setPunches] = useState([])
  const [notes, setNotes] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const loadData = useCallback(async () => {
    const [{ data: requestRows, error: requestError }, { data: employeeRows }] = await Promise.all([
      supabase.from('punch_corrections').select('*').order('created_at', { ascending: false }),
      supabase.from('employees').select('id, name, department'),
    ])
    if (requestError) console.error(requestError)

    const rows = requestRows ?? []
    setRequests(rows)
    setEmployees(employeeRows ?? [])

    // Fetch the punches being corrected so HR can compare old against new.
    const punchIds = rows.map((r) => r.punch_id).filter(Boolean)
    if (punchIds.length > 0) {
      const { data: punchRows } = await supabase.from('punches').select('*').in('id', punchIds)
      setPunches(punchRows ?? [])
    } else {
      setPunches([])
    }
  }, [])

  useEffect(() => {
    setLoading(true)
    loadData().finally(() => setLoading(false))
  }, [loadData])

  const employeeName = useCallback(
    (id) => employees.find((e) => e.id === id)?.name ?? 'Unknown',
    [employees]
  )
  const punchById = useCallback((id) => punches.find((p) => p.id === id) ?? null, [punches])

  const pending = useMemo(() => requests.filter((r) => r.status === 'pending'), [requests])
  const reviewed = useMemo(() => requests.filter((r) => r.status !== 'pending'), [requests])

  async function handleReview(request, approve) {
    const note = (notes[request.id] || '').trim()
    if (!note) {
      setError('Enter a reason for your decision — the employee sees it.')
      return
    }
    setError(null)
    setBusyId(request.id)

    const { error: rpcError } = await supabase.rpc('review_punch_correction', {
      request_id: request.id,
      approve,
      note,
    })

    setBusyId(null)
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    setNotes((prev) => ({ ...prev, [request.id]: '' }))
    loadData()
  }

  if (loading) return <div className="text-sm text-gray-500">Loading requests…</div>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold">Correction requests</h1>
        <p className="text-sm text-gray-500">
          Approving rewrites the punch and records who changed it and why. Declining leaves it
          untouched. Either way the employee sees your reason.
        </p>
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </p>
      )}

      {pending.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 p-8 text-center">
          <IconClockExclamation size={24} className="text-gray-300" />
          <p className="text-sm text-gray-500">Nothing waiting on you.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {pending.map((request) => {
            const original = request.punch_id ? punchById(request.punch_id) : null
            const minutes = requestedMinutes(request)
            return (
              <div key={request.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{employeeName(request.employee_id)}</p>
                    <p className="text-xs text-gray-500">
                      {request.punch_id ? 'Correction to an existing punch' : 'Punch never recorded'} ·
                      asked {formatDateTime(request.created_at)}
                    </p>
                  </div>
                  {minutes != null && (
                    <p className="text-sm tabular-nums text-gray-500">
                      Requested total <span className="font-medium">{formatDuration(minutes)}</span>
                    </p>
                  )}
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {original && (
                    <div className="rounded-lg bg-gray-50 p-3 dark:bg-gray-800/60">
                      <p className="text-xs font-medium uppercase tracking-wide text-gray-400">Currently</p>
                      <p className="mt-1 text-sm tabular-nums">
                        {formatTime(original.clock_in)} –{' '}
                        {original.clock_out ? formatTime(original.clock_out) : 'never clocked out'}
                      </p>
                      {original.break_minutes > 0 && (
                        <p className="text-xs text-gray-500">{original.break_minutes}m break</p>
                      )}
                    </div>
                  )}
                  <div className="rounded-lg bg-accent-50/60 p-3 dark:bg-accent-950/30">
                    <p className="text-xs font-medium uppercase tracking-wide text-accent-700 dark:text-accent-400">
                      Requested
                    </p>
                    <p className="mt-1 text-sm tabular-nums">
                      {request.requested_clock_in ? formatDateTime(request.requested_clock_in) : '—'}
                      {request.requested_clock_out && ` – ${formatTime(request.requested_clock_out)}`}
                    </p>
                    {request.requested_break_minutes > 0 && (
                      <p className="text-xs text-gray-500">{request.requested_break_minutes}m break</p>
                    )}
                  </div>
                </div>

                <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-800/60">
                  <span className="text-gray-500">Their reason: </span>
                  {request.reason}
                </p>

                <div className="mt-3">
                  <label className="label" htmlFor={`note-${request.id}`}>
                    Your reason (required)
                  </label>
                  <textarea
                    id={`note-${request.id}`}
                    rows={2}
                    className="input"
                    placeholder="Confirmed with the site supervisor."
                    value={notes[request.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [request.id]: e.target.value }))}
                  />
                </div>

                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === request.id}
                    onClick={() => handleReview(request, true)}
                    className="btn-primary"
                  >
                    <IconCheck size={15} />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === request.id}
                    onClick={() => handleReview(request, false)}
                    className="btn-danger"
                  >
                    <IconX size={15} />
                    Decline
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {reviewed.length > 0 && (
        <div className="card overflow-hidden">
          <h2 className="border-b border-gray-100 px-4 py-3 text-sm font-semibold dark:border-gray-800">
            Already decided
          </h2>
          <ul>
            {reviewed.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 px-4 py-3 last:border-0 dark:border-gray-800"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">{employeeName(request.employee_id)}</p>
                  <p className="text-xs text-gray-500">
                    {request.reason} · you said: {request.review_note}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                    request.status === 'approved'
                      ? 'bg-accent-100 text-accent-800 dark:bg-accent-900/40 dark:text-accent-300'
                      : 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400'
                  }`}
                >
                  {request.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
