import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { IconArrowLeft, IconEdit, IconMapPin, IconMapPinOff } from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import {
  formatDateShort,
  formatDuration,
  formatTime,
  fromDatetimeLocal,
  punchMinutes,
  toDatetimeLocal,
} from '../lib/time'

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
  const [punches, setPunches] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const [{ data: employeeRow, error: employeeError }, { data: punchRows, error: punchError }] =
      await Promise.all([
        supabase.from('employees').select('*').eq('id', employeeId).single(),
        supabase
          .from('punches')
          .select('*')
          .eq('employee_id', employeeId)
          .order('clock_in', { ascending: false })
          .limit(100),
      ])
    if (employeeError) console.error(employeeError)
    if (punchError) console.error(punchError)
    setEmployee(employeeRow ?? null)
    setPunches(punchRows ?? [])
  }, [employeeId])

  useEffect(() => {
    setLoading(true)
    load().finally(() => setLoading(false))
  }, [load])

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

  if (loading) {
    return <div className="text-sm text-gray-500">Loading punch history…</div>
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
        <p className="text-sm text-gray-500">
          {employee.department || 'No department'} · ${Number(employee.hourly_rate).toFixed(2)}/hr
        </p>
      </div>

      <div className="space-y-3">
        {punches.map((punch) => {
          const missingClockOut = !punch.clock_out
          const isEditing = editingId === punch.id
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
          <div className="card p-8 text-center text-sm text-gray-500">No punches recorded yet.</div>
        )}
      </div>
    </div>
  )
}
