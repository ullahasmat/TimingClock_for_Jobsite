import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  IconArrowLeft,
  IconChevronLeft,
  IconChevronRight,
  IconEdit,
  IconHistory,
  IconMapPin,
  IconMapPinOff,
} from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import {
  addWeeks,
  formatDateShort,
  formatDuration,
  formatTime,
  formatWeekRange,
  fromDatetimeLocal,
  minutesToHours,
  punchMinutes,
  startOfWeek,
  toDatetimeLocal,
} from '../lib/time'

const currency = (n) =>
  n.toLocaleString(undefined, { style: 'currency', currency: 'USD', minimumFractionDigits: 2 })

// history is sorted newest-first. Finds the rate that was in effect on `date` —
// the most recent change at or before it, or the earliest known rate if `date`
// predates the log entirely.
function rateAtDate(history, date, fallback) {
  const target = date.getTime()
  for (const entry of history) {
    if (new Date(entry.changed_at).getTime() <= target) return Number(entry.hourly_rate)
  }
  if (history.length > 0) return Number(history[history.length - 1].hourly_rate)
  return Number(fallback || 0)
}

function LocationLine({ label, lat, lng, address }) {
  if (lat == null) {
    return (
      <p className="flex items-center gap-1.5 text-gray-400">
        <IconMapPinOff size={14} />
        {label}: no location
      </p>
    )
  }
  return (
    <p className="flex items-center gap-1.5 text-gray-500">
      <IconMapPin size={14} />
      {label}: {address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`}
    </p>
  )
}

function EditForm({ punch, onCancel, onSave, saving }) {
  const [clockIn, setClockIn] = useState(toDatetimeLocal(punch.clock_in))
  const [clockOut, setClockOut] = useState(toDatetimeLocal(punch.clock_out) || toDatetimeLocal(new Date()))
  const [breakMinutes, setBreakMinutes] = useState(punch.break_minutes || 0)
  const [reason, setReason] = useState('')

  const previewMinutes = useMemo(() => {
    if (!clockIn || !clockOut) return 0
    const start = new Date(clockIn)
    const end = new Date(clockOut)
    return Math.max(0, (end - start) / 60000 - Number(breakMinutes || 0))
  }, [clockIn, clockOut, breakMinutes])

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-accent-200 bg-accent-50/50 p-4 dark:border-accent-900 dark:bg-accent-950/20">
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
          <label className="label">Break (minutes)</label>
          <input
            type="number"
            min="0"
            className="input"
            value={breakMinutes}
            onChange={(e) => setBreakMinutes(e.target.value)}
          />
        </div>
      </div>

      <p className="text-sm font-medium">
        Recalculated shift total: <span className="tabular-nums">{formatDuration(previewMinutes)}</span>
      </p>

      <div>
        <label className="label">Reason for edit (required)</label>
        <input
          type="text"
          className="input"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Forgot to clock out, corrected from badge log"
        />
      </div>

      <div className="flex gap-2">
        <button
          className="btn-primary"
          disabled={saving || !reason.trim() || !clockIn || !clockOut}
          onClick={() => onSave({ clockIn, clockOut, breakMinutes: Number(breakMinutes || 0), reason: reason.trim() })}
        >
          {saving ? 'Saving…' : 'Save correction'}
        </button>
        <button className="btn-secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </div>
  )
}

export default function PunchDetail() {
  const { employeeId } = useParams()
  const { profile: reviewer } = useAuth()
  const [employee, setEmployee] = useState(null)
  const [rateHistory, setRateHistory] = useState([])
  const [punches, setPunches] = useState([])
  const [weekStart, setWeekStart] = useState(() => startOfWeek())
  const [loadingEmployee, setLoadingEmployee] = useState(true)
  const [loadingWeek, setLoadingWeek] = useState(true)
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [editingRate, setEditingRate] = useState(false)
  const [rateInput, setRateInput] = useState('')
  const [savingRate, setSavingRate] = useState(false)
  const [showRateHistory, setShowRateHistory] = useState(false)

  const weekEnd = useMemo(() => addWeeks(weekStart, 1), [weekStart])
  const isCurrentWeek = useMemo(() => weekStart.getTime() === startOfWeek().getTime(), [weekStart])
  const referenceNow = useMemo(() => (isCurrentWeek ? new Date() : weekEnd), [isCurrentWeek, weekEnd])

  const loadEmployee = useCallback(async () => {
    const [{ data: employeeRow, error: employeeError }, { data: historyRows, error: historyError }] =
      await Promise.all([
        supabase.from('employees').select('*').eq('id', employeeId).single(),
        supabase
          .from('employee_rate_history')
          .select('*')
          .eq('employee_id', employeeId)
          .order('changed_at', { ascending: false }),
      ])
    if (employeeError) console.error(employeeError)
    if (historyError) console.error(historyError)
    setEmployee(employeeRow ?? null)
    setRateHistory(historyRows ?? [])
  }, [employeeId])

  const loadWeek = useCallback(async () => {
    const { data: punchRows, error: punchError } = await supabase
      .from('punches')
      .select('*')
      .eq('employee_id', employeeId)
      .gte('clock_in', weekStart.toISOString())
      .lt('clock_in', weekEnd.toISOString())
      .order('clock_in', { ascending: false })
    if (punchError) console.error(punchError)
    setPunches(punchRows ?? [])
  }, [employeeId, weekStart, weekEnd])

  useEffect(() => {
    setLoadingEmployee(true)
    loadEmployee().finally(() => setLoadingEmployee(false))
  }, [loadEmployee])

  useEffect(() => {
    setLoadingWeek(true)
    loadWeek().finally(() => setLoadingWeek(false))
  }, [loadWeek])

  const weekTotals = useMemo(() => {
    let minutes = 0
    let pay = 0
    for (const punch of punches) {
      const punchMins = punchMinutes(punch, referenceNow)
      minutes += punchMins
      pay += minutesToHours(punchMins) * rateAtDate(rateHistory, new Date(punch.clock_in), employee?.hourly_rate)
    }
    return { minutes, pay }
  }, [punches, rateHistory, referenceNow, employee])

  async function handleSaveEdit(punchId, { clockIn, clockOut, breakMinutes, reason }) {
    setSaving(true)
    const { data, error } = await supabase
      .from('punches')
      .update({
        clock_in: fromDatetimeLocal(clockIn),
        clock_out: fromDatetimeLocal(clockOut),
        break_minutes: breakMinutes,
        edited_by: reviewer.id,
        edit_reason: reason,
        edited_at: new Date().toISOString(),
      })
      .eq('id', punchId)
      .select()
      .single()
    setSaving(false)
    if (error) {
      console.error(error)
      return
    }
    setPunches((prev) => prev.map((p) => (p.id === data.id ? data : p)))
    setEditingId(null)
  }

  function handleStartEditRate() {
    setRateInput(String(employee.hourly_rate ?? 0))
    setEditingRate(true)
  }

  async function handleSaveRate() {
    const rate = Math.max(0, Number(rateInput) || 0)
    setSavingRate(true)
    const { error } = await supabase.from('employees').update({ hourly_rate: rate }).eq('id', employeeId)
    setSavingRate(false)
    if (error) {
      console.error(error)
      return
    }
    setEmployee((prev) => (prev ? { ...prev, hourly_rate: rate } : prev))
    setEditingRate(false)
    loadEmployee()
  }

  if (loadingEmployee) {
    return <div className="text-sm text-gray-500">Loading employee…</div>
  }

  if (!employee) {
    return <div className="text-sm text-gray-500">Employee not found.</div>
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/dashboard" className="flex items-center gap-1.5 text-sm font-medium text-accent-600 hover:underline">
          <IconArrowLeft size={15} />
          Back to dashboard
        </Link>
        <h1 className="mt-2 text-lg font-semibold">{employee.name}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
          <span>{employee.department || 'No department'}</span>
          <span>·</span>
          {editingRate ? (
            <span className="flex items-center gap-1.5">
              <span className="text-gray-400">$</span>
              <input
                type="number"
                min="0"
                step="0.25"
                autoFocus
                className="input w-20 !py-1 text-right tabular-nums"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                disabled={savingRate}
              />
              <span>/hr</span>
              <button className="btn-primary !px-2 !py-1 text-xs" onClick={handleSaveRate} disabled={savingRate}>
                {savingRate ? 'Saving…' : 'Save'}
              </button>
              <button
                className="btn-secondary !px-2 !py-1 text-xs"
                onClick={() => setEditingRate(false)}
                disabled={savingRate}
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              className="flex items-center gap-1 font-medium text-gray-700 hover:text-accent-600 dark:text-gray-200"
              onClick={handleStartEditRate}
            >
              ${Number(employee.hourly_rate).toFixed(2)}/hr
              <IconEdit size={13} />
            </button>
          )}
          {rateHistory.length > 1 && (
            <button
              type="button"
              onClick={() => setShowRateHistory((prev) => !prev)}
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-accent-600"
            >
              <IconHistory size={13} />
              {showRateHistory ? 'Hide rate history' : 'Rate history'}
            </button>
          )}
        </div>

        {showRateHistory && (
          <ul className="mt-2 space-y-1 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500 dark:bg-gray-800/60">
            {rateHistory.map((entry, i) => (
              <li key={entry.id} className="flex items-center justify-between gap-3 tabular-nums">
                <span>{currency(Number(entry.hourly_rate))}/hr</span>
                <span>
                  {i === 0 ? 'Current · since' : 'Since'} {formatDateShort(entry.changed_at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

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
          <p className="text-xs text-gray-500">{isCurrentWeek ? 'This week' : weekStart.getFullYear()}</p>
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
          <p className="text-xs font-medium uppercase tracking-wide text-gray-400">Hours this week</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{minutesToHours(weekTotals.minutes).toFixed(2)} hrs</p>
          <p className="text-xs text-gray-500">{formatDuration(weekTotals.minutes)}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-400">Estimated pay</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{currency(weekTotals.pay)}</p>
          <p className="text-xs text-gray-500">At the rate in effect during each shift</p>
        </div>
      </div>

      {loadingWeek ? (
        <div className="text-sm text-gray-500">Loading punches…</div>
      ) : (
        <div className="space-y-3">
          {punches.map((punch) => {
            const missingClockOut = !punch.clock_out
            const isEditing = editingId === punch.id
            const punchRate = rateAtDate(rateHistory, new Date(punch.clock_in), employee.hourly_rate)
            return (
              <div key={punch.id} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{formatDateShort(punch.clock_in)}</p>
                    <p className="text-sm text-gray-600 dark:text-gray-300">
                      {formatTime(punch.clock_in)} – {missingClockOut ? 'missing clock out' : formatTime(punch.clock_out)}
                      {punch.break_minutes > 0 && ` · ${punch.break_minutes} min break`}
                    </p>
                    <p className="text-sm font-medium text-gray-700 dark:text-gray-200">
                      {missingClockOut ? '—' : formatDuration(punchMinutes(punch))}
                    </p>
                  </div>

                  {missingClockOut && !isEditing && (
                    <button className="btn-secondary" onClick={() => setEditingId(punch.id)}>
                      <IconEdit size={15} />
                      Fix missed punch
                    </button>
                  )}
                </div>

                <div className="mt-3 space-y-1 text-xs">
                  <LocationLine label="Clock in" lat={punch.in_lat} lng={punch.in_lng} address={punch.in_address} />
                  {!missingClockOut && (
                    <LocationLine label="Clock out" lat={punch.out_lat} lng={punch.out_lng} address={punch.out_address} />
                  )}
                  <p className="text-gray-400">Rate that day: {currency(punchRate)}/hr</p>
                </div>

                {punch.edited_by && (
                  <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500 dark:bg-gray-800/60">
                    Edited on {formatDateShort(punch.edited_at)}: "{punch.edit_reason}"
                  </p>
                )}

                {isEditing && (
                  <EditForm
                    punch={punch}
                    saving={saving}
                    onCancel={() => setEditingId(null)}
                    onSave={(payload) => handleSaveEdit(punch.id, payload)}
                  />
                )}
              </div>
            )
          })}

          {punches.length === 0 && (
            <div className="card p-8 text-center text-sm text-gray-500">No punches this week.</div>
          )}
        </div>
      )}
    </div>
  )
}
