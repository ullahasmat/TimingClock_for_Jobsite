import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  IconAlertTriangle,
  IconChevronLeft,
  IconCheck,
  IconChevronRight,
  IconEye,
  IconEyeOff,
  IconMapPin,
  IconPencil,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import CorrectionRequestForm from '../components/CorrectionRequestForm'
import {
  addWeeks,
  formatDateTime,
  formatDuration,
  formatHours,
  formatTime,
  formatWeekRange,
  minutesToHours,
  punchMinutes,
  startOfWeek,
  toDateKey,
  weekdayIndex,
  WEEKDAY_LABELS,
} from '../lib/time'

const currency = (n) =>
  n.toLocaleString(undefined, { style: 'currency', currency: 'USD', minimumFractionDigits: 2 })

export default function Timecard() {
  const { profile } = useAuth()
  const [weekStart, setWeekStart] = useState(() => startOfWeek())
  // Pay is hidden by default so a timecard can be opened on a shared or overlooked
  // screen without putting the person's rate on display.
  const [showPay, setShowPay] = useState(false)
  const [punches, setPunches] = useState([])
  const [sites, setSites] = useState([])
  const [requests, setRequests] = useState([])
  const [paidAt, setPaidAt] = useState(null) // when HR marked this week paid, or null
  const [formTarget, setFormTarget] = useState(null) // punch id, or 'new'
  const [loading, setLoading] = useState(true)

  const weekEnd = useMemo(() => addWeeks(weekStart, 1), [weekStart])
  const weekKey = useMemo(() => toDateKey(weekStart), [weekStart])
  const isCurrentWeek = useMemo(
    () => weekStart.getTime() === startOfWeek().getTime(),
    [weekStart]
  )

  const loadWeek = useCallback(async () => {
    if (!profile) return
    const [
      { data: punchRows, error: punchError },
      { data: siteRows },
      { data: requestRows },
      { data: payMarkRows },
    ] = await Promise.all([
        supabase
          .from('punches')
          .select('*')
          .eq('employee_id', profile.id)
          .gte('clock_in', weekStart.toISOString())
          .lt('clock_in', weekEnd.toISOString())
          .order('clock_in', { ascending: true }),
        supabase.from('locations').select('id, name'),
        supabase
          .from('punch_corrections')
          .select('*')
          .eq('employee_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(50),
      // The same row HR ticks on the weekly timesheet — one source of truth, so
      // the two sides can't disagree about whether a week was paid.
      supabase
        .from('pay_marks')
        .select('marked_at')
        .eq('employee_id', profile.id)
        .eq('week_start', weekKey)
        .maybeSingle(),
    ])
    if (punchError) console.error(punchError)
    setPunches(punchRows ?? [])
    setSites(siteRows ?? [])
    setRequests(requestRows ?? [])
    setPaidAt(payMarkRows?.marked_at ?? null)
  }, [profile, weekStart, weekEnd, weekKey])

  useEffect(() => {
    setLoading(true)
    loadWeek().finally(() => setLoading(false))
  }, [loadWeek])

  const siteName = useCallback(
    (id) => sites.find((s) => s.id === id)?.name ?? null,
    [sites]
  )

  const pendingByPunch = useMemo(() => {
    const map = new Map()
    for (const request of requests) {
      if (request.status === 'pending' && request.punch_id) map.set(request.punch_id, request)
    }
    return map
  }, [requests])

  function handleSubmitted() {
    setFormTarget(null)
    loadWeek()
  }

  async function handleWithdraw(id) {
    const { error: deleteError } = await supabase.from('punch_corrections').delete().eq('id', id)
    if (deleteError) {
      console.error(deleteError)
      return
    }
    setRequests((prev) => prev.filter((r) => r.id !== id))
  }

  // Only close out open punches against "now" if we're looking at the live week —
  // an unclosed punch in a past week is a missed punch, not time still accruing.
  const referenceNow = useMemo(
    () => (isCurrentWeek ? new Date() : weekEnd),
    [isCurrentWeek, weekEnd]
  )

  const days = useMemo(() => {
    const buckets = WEEKDAY_LABELS.map((label, index) => {
      const date = new Date(weekStart)
      date.setDate(date.getDate() + index)
      return { label, date, punches: [], minutes: 0 }
    })
    for (const punch of punches) {
      const bucket = buckets[weekdayIndex(punch.clock_in)]
      if (!bucket) continue
      bucket.punches.push(punch)
      bucket.minutes += punchMinutes(punch, referenceNow)
    }
    return buckets
  }, [punches, weekStart, referenceNow])

  const totalMinutes = useMemo(() => days.reduce((sum, d) => sum + d.minutes, 0), [days])
  const weekdayMinutes = useMemo(
    () => days.slice(0, 5).reduce((sum, d) => sum + d.minutes, 0),
    [days]
  )
  const overtime = weekdayMinutes / 60 > 40

  // Straight time on every hour worked this week — the same arithmetic HR's dashboard
  // uses, so the two numbers never disagree. No overtime multiplier is applied.
  const hourlyRate = Number(profile?.hourly_rate ?? 0)
  const weeklyEarnings = minutesToHours(totalMinutes) * hourlyRate

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">My timecard</h1>
          <p className="text-sm text-gray-500">Review your punches for any week.</p>
        </div>
        <button
          type="button"
          onClick={() => setFormTarget(formTarget === 'new' ? null : 'new')}
          className="btn-secondary"
        >
          <IconPlus size={15} />
          Report a missed punch
        </button>
      </div>

      {formTarget === 'new' && (
        <CorrectionRequestForm
          employeeId={profile.id}
          onCancel={() => setFormTarget(null)}
          onSubmitted={handleSubmitted}
        />
      )}

      <div className="card flex items-center justify-between p-4">
        <button
          type="button"
          onClick={() => setWeekStart((prev) => addWeeks(prev, -1))}
          className="btn-secondary !px-2 !py-1.5"
          title="Previous week"
        >
          <IconChevronLeft size={16} />
        </button>

        <div className="text-center">
          <p className="text-sm font-semibold">{formatWeekRange(weekStart)}</p>
          <p className="text-xs text-gray-500">
            {isCurrentWeek ? 'This week' : weekStart.getFullYear()}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setWeekStart((prev) => addWeeks(prev, 1))}
          disabled={isCurrentWeek}
          className="btn-secondary !px-2 !py-1.5"
          title="Next week"
        >
          <IconChevronRight size={16} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-400">Week total</p>
          <p className="mt-1 text-2xl font-semibold">{formatHours(totalMinutes)} hrs</p>
          <p className="text-xs text-gray-500">{formatDuration(totalMinutes)}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-400">Mon–Fri</p>
          <p className="mt-1 flex items-center gap-1.5 text-2xl font-semibold">
            {overtime && (
              <span title="Over 40 hours">
                <IconAlertTriangle size={18} className="text-amber-500" />
              </span>
            )}
            {formatHours(weekdayMinutes)} hrs
          </p>
          <p className="text-xs text-gray-500">{overtime ? 'Overtime this week' : 'Within 40 hours'}</p>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-400">Pay</p>
            {paidAt ? (
              <span className="flex items-center gap-1 rounded-full bg-accent-100 px-2 py-0.5 text-xs font-medium text-accent-800 dark:bg-accent-900/40 dark:text-accent-300">
                <IconCheck size={12} />
                Paid
              </span>
            ) : (
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                Not paid yet
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowPay((prev) => !prev)}
            aria-pressed={showPay}
            className="btn-secondary !px-2 !py-1 !text-xs"
          >
            {showPay ? <IconEyeOff size={14} /> : <IconEye size={14} />}
            {showPay ? 'Hide' : 'Show'}
          </button>
        </div>

        <p className="mt-1 text-2xl font-semibold tabular-nums">
          {showPay ? currency(weeklyEarnings) : '••••••'}
        </p>
        <p className="text-xs text-gray-500">
          {showPay ? (
            <>
              Earned this week · {formatHours(totalMinutes)} hrs ×{' '}
              <span className="tabular-nums">{currency(hourlyRate)}</span>/hr
            </>
          ) : (
            'Earned this week · rate hidden'
          )}
        </p>

        {showPay && hourlyRate === 0 && (
          <p className="mt-2 text-xs text-amber-600 dark:text-amber-500">
            No hourly rate on file yet — ask HR to set yours.
          </p>
        )}
        {showPay && hourlyRate > 0 && (
          <p className="mt-2 text-xs text-gray-500">
            Estimate before taxes and deductions. Overtime is not multiplied here.
          </p>
        )}
        <p className="mt-2 text-xs text-gray-500">
          {paidAt
            ? `HR marked this week paid on ${formatDateTime(paidAt)}.`
            : 'HR has not marked this week paid.'}
        </p>
      </div>

      {loading ? (
        <div className="text-sm text-gray-500">Loading your timecard…</div>
      ) : (
        <div className="card overflow-hidden">
          {days.map((day) => (
            <div key={day.label} className="border-b border-gray-100 last:border-0 dark:border-gray-800">
              <div className="flex items-center justify-between bg-gray-50 px-4 py-2 dark:bg-gray-800/50">
                <p className="text-sm font-medium">
                  {day.label}{' '}
                  <span className="font-normal text-gray-500">
                    {day.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </span>
                </p>
                <p className="text-sm tabular-nums text-gray-600 dark:text-gray-300">
                  {day.minutes > 0 ? formatDuration(day.minutes) : '—'}
                </p>
              </div>

              {day.punches.length > 0 && (
                <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                  {day.punches.map((punch) => {
                    const inSite = siteName(punch.in_location_id)
                    const outSite = siteName(punch.out_location_id)
                    return (
                      <li key={punch.id} className="px-4 py-3">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-sm tabular-nums">
                            {formatTime(punch.clock_in)} –{' '}
                            {punch.clock_out ? (
                              formatTime(punch.clock_out)
                            ) : (
                              <span className="font-medium text-amber-600 dark:text-amber-500">
                                still open
                              </span>
                            )}
                          </p>
                          <p className="shrink-0 text-sm tabular-nums text-gray-500">
                            {formatDuration(punchMinutes(punch, referenceNow))}
                          </p>
                        </div>

                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
                          {punch.break_minutes > 0 && <span>{punch.break_minutes}m break</span>}
                          {(inSite || outSite) && (
                            <span className="flex items-center gap-1">
                              <IconMapPin size={12} />
                              {inSite === outSite || !outSite ? inSite : `${inSite ?? '—'} → ${outSite}`}
                            </span>
                          )}
                          {(punch.in_offsite || punch.out_offsite) && (
                            <span className="flex items-center gap-1 text-amber-600 dark:text-amber-500">
                              <IconAlertTriangle size={12} />
                              {punch.in_offsite && punch.out_offsite
                                ? 'Off-site both ways'
                                : punch.in_offsite
                                  ? 'Clocked in off-site'
                                  : 'Clocked out off-site'}
                            </span>
                          )}
                          {punch.edited_at && (
                            <span className="italic">Edited by HR — {punch.edit_reason}</span>
                          )}
                        </div>

                        <div className="mt-2">
                          {pendingByPunch.has(punch.id) ? (
                            <span className="text-xs font-medium text-accent-700 dark:text-accent-400">
                              Correction requested — waiting on HR
                            </span>
                          ) : (
                            formTarget !== punch.id && (
                              <button
                                type="button"
                                onClick={() => setFormTarget(punch.id)}
                                className="flex items-center gap-1 text-xs font-medium text-accent-600 hover:underline"
                              >
                                <IconPencil size={12} />
                                Request a correction
                              </button>
                            )
                          )}
                        </div>

                        {formTarget === punch.id && (
                          <CorrectionRequestForm
                            punch={punch}
                            employeeId={profile.id}
                            onCancel={() => setFormTarget(null)}
                            onSubmitted={handleSubmitted}
                          />
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ))}

          {punches.length === 0 && !loading && (
            <p className="px-4 py-8 text-center text-sm text-gray-500">No punches this week.</p>
          )}
        </div>
      )}

      {requests.length > 0 && (
        <div className="card overflow-hidden">
          <h2 className="border-b border-gray-100 px-4 py-3 text-sm font-semibold dark:border-gray-800">
            My correction requests
          </h2>
          <ul>
            {requests.map((request) => (
              <li
                key={request.id}
                className="border-b border-gray-100 px-4 py-3 last:border-0 dark:border-gray-800"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm">
                      {request.punch_id ? 'Correction' : 'Missed punch'} ·{' '}
                      <span className="tabular-nums text-gray-500">
                        {formatDateTime(request.requested_clock_in)}
                        {request.requested_clock_out && ` – ${formatTime(request.requested_clock_out)}`}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-gray-500">You said: {request.reason}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <StatusPill status={request.status} />
                    {request.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleWithdraw(request.id)}
                        className="btn-secondary !px-2 !py-1"
                        title="Withdraw request"
                      >
                        <IconTrash size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {request.review_note && (
                  <p
                    className={`mt-2 rounded-lg px-3 py-2 text-xs ${
                      request.status === 'approved'
                        ? 'bg-accent-50 text-accent-800 dark:bg-accent-900/30 dark:text-accent-300'
                        : 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400'
                    }`}
                  >
                    HR {request.status} this on {formatDateTime(request.reviewed_at)} —{' '}
                    {request.review_note}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function StatusPill({ status }) {
  const styles = {
    pending: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
    approved: 'bg-accent-100 text-accent-800 dark:bg-accent-900/40 dark:text-accent-300',
    declined: 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400',
  }
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${styles[status]}`}>
      {status}
    </span>
  )
}
