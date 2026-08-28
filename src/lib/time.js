// Shift/timesheet time helpers. Weeks run Monday–Sunday.

export function startOfWeek(date = new Date()) {
  const d = new Date(date)
  const day = d.getDay() // 0 = Sunday
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  d.setHours(0, 0, 0, 0)
  return d
}

export function endOfWeek(date = new Date()) {
  const start = startOfWeek(date)
  const end = new Date(start)
  end.setDate(end.getDate() + 7)
  return end
}

export function addWeeks(date, count) {
  const d = new Date(date)
  d.setDate(d.getDate() + count * 7)
  return d
}

// "Mar 3 – 9" / "Mar 31 – Apr 6" for a Monday-start week.
export function formatWeekRange(weekStart) {
  const start = new Date(weekStart)
  const end = new Date(weekStart)
  end.setDate(end.getDate() + 6)
  const sameMonth = start.getMonth() === end.getMonth()
  const startLabel = start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const endLabel = end.toLocaleDateString(
    undefined,
    sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' }
  )
  return `${startLabel} – ${endLabel}`
}

export function startOfDay(date = new Date()) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

export function endOfDay(date = new Date()) {
  const d = new Date(date)
  d.setHours(23, 59, 59, 999)
  return d
}

// Net minutes for a punch: clock_out - clock_in - break_minutes. Uses `now` for open punches.
export function punchMinutes(punch, now = new Date()) {
  if (!punch.clock_in) return 0
  const start = new Date(punch.clock_in)
  const end = punch.clock_out ? new Date(punch.clock_out) : now
  const rawMinutes = (end - start) / 60000
  return Math.max(0, rawMinutes - (punch.break_minutes || 0))
}

export function minutesToHours(minutes) {
  return minutes / 60
}

export function formatHours(minutes) {
  return minutesToHours(minutes).toFixed(2)
}

export function formatDuration(minutes) {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${h}h ${String(m).padStart(2, '0')}m`
}

export function formatClock(seconds) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':')
}

export function formatDateShort(dateLike) {
  return new Date(dateLike).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function formatTime(dateLike) {
  if (!dateLike) return '—'
  return new Date(dateLike).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatDateTime(dateLike) {
  if (!dateLike) return '—'
  return new Date(dateLike).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function weekdayIndex(dateLike) {
  // 0 = Monday ... 6 = Sunday
  const day = new Date(dateLike).getDay()
  return day === 0 ? 6 : day - 1
}

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// For <input type="datetime-local"> — expects local time with no timezone suffix.
export function toDatetimeLocal(dateLike) {
  if (!dateLike) return ''
  const d = new Date(dateLike)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`
}

export function fromDatetimeLocal(value) {
  if (!value) return null
  return new Date(value).toISOString()
}

// "2026-08-24" in local time — the key a week is stored under in pay_marks.
// toISOString() would shift a Monday-midnight date back a day west of UTC.
export function toDateKey(dateLike) {
  const d = new Date(dateLike)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
