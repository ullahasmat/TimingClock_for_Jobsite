import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconAlertTriangle, IconChevronRight, IconMapPinOff } from '@tabler/icons-react'
import { supabase } from '../lib/supabaseClient'
import { minutesToHours, punchMinutes, startOfWeek, weekdayIndex, WEEKDAY_LABELS } from '../lib/time'

const currency = (n) =>
  n.toLocaleString(undefined, { style: 'currency', currency: 'USD', minimumFractionDigits: 2 })

export default function HrDashboard() {
  const navigate = useNavigate()
  const [employees, setEmployees] = useState([])
  const [punches, setPunches] = useState([])
  const [loading, setLoading] = useState(true)
  const [savingRateFor, setSavingRateFor] = useState(null)

  const loadData = useCallback(async () => {
    const weekStart = startOfWeek()
    const [{ data: employeeRows, error: employeeError }, { data: punchRows, error: punchError }] =
      await Promise.all([
        // Employees only. HR doesn't clock in, so an HR row would sit here forever at
        // 0.00 hours with an editable pay rate that means nothing.
        supabase.from('employees').select('*').eq('active', true).eq('role', 'employee').order('name'),
        supabase.from('punches').select('*').gte('clock_in', weekStart.toISOString()),
      ])
    if (employeeError) console.error(employeeError)
    if (punchError) console.error(punchError)
    setEmployees(employeeRows ?? [])
    setPunches(punchRows ?? [])
  }, [])

  useEffect(() => {
    setLoading(true)
    loadData().finally(() => setLoading(false))
  }, [loadData])

  const rows = useMemo(() => {
    return employees.map((employee) => {
      const employeePunches = punches.filter((p) => p.employee_id === employee.id)
      const dayMinutes = [0, 0, 0, 0, 0] // Mon–Fri
      for (const punch of employeePunches) {
        const idx = weekdayIndex(punch.clock_in)
        if (idx < 5) dayMinutes[idx] += punchMinutes(punch)
      }
      const totalMinutes = dayMinutes.reduce((a, b) => a + b, 0)
      const totalHours = minutesToHours(totalMinutes)
      const pay = totalHours * Number(employee.hourly_rate || 0)
      const offsiteCount = employeePunches.filter((p) => p.in_offsite || p.out_offsite).length
      return { employee, dayMinutes, totalHours, pay, overtime: totalHours > 40, offsiteCount }
    })
  }, [employees, punches])

  const grandTotal = useMemo(() => rows.reduce((sum, r) => sum + r.pay, 0), [rows])

  async function handleRateChange(employeeId, value) {
    const rate = Math.max(0, Number(value) || 0)
    setEmployees((prev) => prev.map((e) => (e.id === employeeId ? { ...e, hourly_rate: rate } : e)))
  }

  async function handleRateBlur(employeeId, value) {
    const rate = Math.max(0, Number(value) || 0)
    setSavingRateFor(employeeId)
    const { error } = await supabase.from('employees').update({ hourly_rate: rate }).eq('id', employeeId)
    setSavingRateFor(null)
    if (error) console.error(error)
  }

  if (loading) {
    return <div className="text-sm text-gray-500">Loading timesheet…</div>
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold">Weekly timesheet</h1>
        <p className="text-sm text-gray-500">Monday–Friday hours for the current week. Click an employee for punch details.</p>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-400 dark:border-gray-800">
              <th className="px-4 py-3 font-medium">Employee</th>
              {WEEKDAY_LABELS.slice(0, 5).map((label) => (
                <th key={label} className="px-3 py-3 text-right font-medium">
                  {label}
                </th>
              ))}
              <th className="px-3 py-3 text-right font-medium">Total hrs</th>
              <th className="px-3 py-3 text-right font-medium">Rate / hr</th>
              <th className="px-4 py-3 text-right font-medium">Weekly pay</th>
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
                <td className="px-3 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1">
                    <span className="text-gray-400">$</span>
                    <input
                      type="number"
                      min="0"
                      step="0.25"
                      value={employee.hourly_rate}
                      onChange={(e) => handleRateChange(employee.id, e.target.value)}
                      onBlur={(e) => handleRateBlur(employee.id, e.target.value)}
                      className="input w-20 !py-1 text-right tabular-nums"
                      disabled={savingRateFor === employee.id}
                    />
                  </div>
                </td>
                <td className="px-4 py-3 text-right font-medium tabular-nums">{currency(pay)}</td>
                <td className="px-2 py-3 text-gray-300">
                  <IconChevronRight size={16} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-500">
                  No active employees yet.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t border-gray-200 font-semibold dark:border-gray-800">
                <td className="px-4 py-3" colSpan={7}>
                  Grand total
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{currency(grandTotal)}</td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}
