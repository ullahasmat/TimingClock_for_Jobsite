import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconMapPinOff,
} from '@tabler/icons-react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import {
  addWeeks,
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

export default function HrDashboard() {
  const navigate = useNavigate()
  const { profile } = useAuth()
  const [weekStart, setWeekStart] = useState(() => startOfWeek())
  const weekEnd = useMemo(() => addWeeks(weekStart, 1), [weekStart])
  const weekKey = useMemo(() => toDateKey(weekStart), [weekStart])
  const isCurrentWeek = useMemo(
    () => weekStart.getTime() === startOfWeek().getTime(),
    [weekStart]
  )
  const [employees, setEmployees] = useState([])
  const [punches, setPunches] = useState([])
  const [sites, setSites] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedSiteId, setSelectedSiteId] = useState(null)
  // employee ids marked paid for the week on screen; a row's existence is the mark.
  const [paidIds, setPaidIds] = useState(() => new Set())
  const [savingPaidId, setSavingPaidId] = useState(null)
  const [paidError, setPaidError] = useState(null)

  const loadData = useCallback(async () => {
    const [
      { data: employeeRows, error: employeeError },
      { data: punchRows, error: punchError },
      { data: siteRows, error: siteError },
      { data: paidRows, error: payMarkError },
    ] = await Promise.all([
      // Employees only. HR doesn't clock in, so an HR row would sit here forever at
      // 0.00 hours with an editable pay rate that means nothing.
      supabase.from('employees').select('*').eq('active', true).eq('role', 'employee').order('name'),
      supabase
        .from('punches')
        .select('*')
        .gte('clock_in', weekStart.toISOString())
        .lt('clock_in', weekEnd.toISOString()),
      supabase.from('locations').select('*').eq('active', true).order('name'),
      supabase.from('pay_marks').select('employee_id').eq('week_start', weekKey),
    ])
    if (employeeError) console.error(employeeError)
    if (punchError) console.error(punchError)
    if (siteError) console.error(siteError)
    if (payMarkError) console.error(payMarkError)
    setEmployees(employeeRows ?? [])
    setPunches(punchRows ?? [])
    setSites(siteRows ?? [])
    setPaidIds(new Set((paidRows ?? []).map((row) => row.employee_id)))
  }, [weekStart, weekEnd, weekKey])

  useEffect(() => {
    setLoading(true)
    loadData().finally(() => setLoading(false))
  }, [loadData])

  const sitePunches = useMemo(() => {
    if (!selectedSiteId) return punches
    return punches.filter((p) => p.in_location_id === selectedSiteId || p.out_location_id === selectedSiteId)
  }, [punches, selectedSiteId])

  // Only close out open punches against "now" on the live week — an unclosed punch
  // in a past week is a missed punch, not time still accruing.
  const referenceNow = useMemo(
    () => (isCurrentWeek ? new Date() : weekEnd),
    [isCurrentWeek, weekEnd]
  )

  const rows = useMemo(() => {
    return employees
      .map((employee) => {
        const employeePunches = sitePunches.filter((p) => p.employee_id === employee.id)
        const dayMinutes = [0, 0, 0, 0, 0, 0, 0] // Mon–Sun
        for (const punch of employeePunches) {
          const idx = weekdayIndex(punch.clock_in)
          dayMinutes[idx] += punchMinutes(punch, referenceNow)
        }
        const totalMinutes = dayMinutes.reduce((a, b) => a + b, 0)
        const totalHours = minutesToHours(totalMinutes)
        const pay = totalHours * Number(employee.hourly_rate || 0)
        const offsiteCount = employeePunches.filter((p) => p.in_offsite || p.out_offsite).length
        return { employee, dayMinutes, totalHours, pay, overtime: totalHours > 40, offsiteCount }
      })
      .filter((row) => !selectedSiteId || row.dayMinutes.some((m) => m > 0))
  }, [employees, sitePunches, selectedSiteId, referenceNow])

  const grandTotal = useMemo(() => rows.reduce((sum, r) => sum + r.pay, 0), [rows])

  // Marking is a write to the server first: the tick the employee sees on their
  // own timecard is this same row, so local state must never run ahead of it.
  async function togglePaid(employeeId) {
    const wasPaid = paidIds.has(employeeId)
    setSavingPaidId(employeeId)
    setPaidError(null)
    const { error } = wasPaid
      ? await supabase.from('pay_marks').delete().eq('employee_id', employeeId).eq('week_start', weekKey)
      : await supabase
          .from('pay_marks')
          .insert({ org_id: profile.org_id, employee_id: employeeId, week_start: weekKey })
    setSavingPaidId(null)
    if (error) {
      // A rejected write leaves the box unticked, which looks like a dead click.
      // Say so out loud rather than only in the console.
      console.error(error)
      setPaidError(error.message ?? 'Could not save that pay mark.')
      return
    }
    setPaidIds((prev) => {
      const next = new Set(prev)
      if (wasPaid) next.delete(employeeId)
      else next.add(employeeId)
      return next
    })
  }

  // Only blank the page on the very first load. Paging to another week keeps the
  // week picker on screen instead of yanking it away mid-click.
  if (loading && employees.length === 0) {
    return <div className="text-sm text-gray-500">Loading timesheet…</div>
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold">Weekly timesheet</h1>
        <p className="text-sm text-gray-500">
          Monday–Sunday hours. Page back for any past week. Click an employee for punch details.
        </p>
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

      {sites.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedSiteId(null)}
            className={selectedSiteId === null ? 'btn-primary !py-1.5 text-sm' : 'btn-secondary !py-1.5 text-sm'}
          >
            All sites
          </button>
          {sites.map((site) => (
            <button
              key={site.id}
              type="button"
              onClick={() => setSelectedSiteId(site.id)}
              className={selectedSiteId === site.id ? 'btn-primary !py-1.5 text-sm' : 'btn-secondary !py-1.5 text-sm'}
            >
              {site.name}
            </button>
          ))}
        </div>
      )}

      {paidError && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
          Pay mark not saved — {paidError}
        </p>
      )}

      <div className={`card overflow-x-auto${loading ? ' opacity-60' : ''}`}>
        <table className="w-full min-w-[1000px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-400 dark:border-gray-800">
              <th className="px-4 py-3 font-medium">Employee</th>
              {WEEKDAY_LABELS.map((label) => (
                <th key={label} className="px-3 py-3 text-right font-medium">
                  {label}
                </th>
              ))}
              <th className="px-3 py-3 text-right font-medium">Total hrs</th>
              <th className="px-3 py-3 text-right font-medium">Rate / hr</th>
              <th className="px-4 py-3 text-right font-medium">Weekly pay</th>
              <th className="px-3 py-3 text-center font-medium">Paid</th>
              <th className="w-8"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ employee, dayMinutes, totalHours, pay, overtime, offsiteCount }) => (
              <tr
                key={employee.id}
                onClick={() => navigate(`/dashboard/employee/${employee.id}`)}
                className="cursor-pointer border-b border-gray-100 last:border-0 hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-800/60"
              >
                <td className="px-4 py-3">
                  <p className="flex items-center gap-1.5 font-medium">
                    {employee.name}
                    {offsiteCount > 0 && (
                      <span
                        className="flex items-center gap-0.5 text-xs font-normal text-amber-600 dark:text-amber-500"
                        title={`${offsiteCount} punch${offsiteCount === 1 ? '' : 'es'} outside every job site`}
                      >
                        <IconMapPinOff size={13} />
                        {offsiteCount}
                      </span>
                    )}
                  </p>
                  {employee.department && <p className="text-xs text-gray-500">{employee.department}</p>}
                </td>
                {dayMinutes.map((mins, i) => (
                  <td key={i} className="px-3 py-3 text-right tabular-nums text-gray-600 dark:text-gray-300">
                    {mins > 0 ? minutesToHours(mins).toFixed(2) : '—'}
                  </td>
                ))}
                <td className="px-3 py-3 text-right font-medium tabular-nums">
                  <div className="flex items-center justify-end gap-1.5">
                    {overtime && (
                      <span title="Over 40 hours this week">
                        <IconAlertTriangle size={14} className="text-amber-500" />
                      </span>
                    )}
                    {totalHours.toFixed(2)}
                  </div>
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-gray-600 dark:text-gray-300">
                  {currency(Number(employee.hourly_rate || 0))}
                </td>
                <td className="px-4 py-3 text-right font-medium tabular-nums">{currency(pay)}</td>
                <td className="px-3 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={paidIds.has(employee.id)}
                      disabled={savingPaidId === employee.id}
                      onChange={() => togglePaid(employee.id)}
                      className="h-4 w-4 cursor-pointer accent-accent-600"
                      title={paidIds.has(employee.id) ? 'Marked paid — click to undo' : 'Mark this week paid'}
                    />
                    <span className="sr-only">Mark {employee.name} paid for this week</span>
                  </label>
                </td>
                <td className="px-2 py-3 text-gray-300">
                  <IconChevronRight size={16} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={13} className="px-4 py-8 text-center text-sm text-gray-500">
                  {selectedSiteId
                    ? 'No one clocked in at this site that week.'
                    : 'No active employees yet.'}
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t border-gray-200 font-semibold dark:border-gray-800">
                <td className="px-4 py-3" colSpan={10}>
                  Grand total
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{currency(grandTotal)}</td>
                <td className="px-3 py-3 text-center">
                  <span className="flex items-center justify-center gap-1 text-xs font-normal text-gray-500">
                    <IconCheck size={13} />
                    {rows.filter((r) => paidIds.has(r.employee.id)).length}/{rows.length}
                  </span>
                </td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}
