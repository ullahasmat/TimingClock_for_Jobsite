import { useCallback, useEffect, useMemo, useState } from 'react'
import { IconAlertTriangle, IconCoffee, IconMapPin, IconPlayerPlay, IconPlayerStop } from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import { captureLocation } from '../lib/geolocation'
import { formatDistance, matchJobSite } from '../lib/locations'
import {
  formatClock,
  formatDuration,
  formatHours,
  formatTime,
  punchMinutes,
  startOfDay,
  startOfWeek,
} from '../lib/time'

export default function EmployeeClock() {
  const { profile } = useAuth()
  const [openPunch, setOpenPunch] = useState(null)
  const [weekPunches, setWeekPunches] = useState([])
  const [sites, setSites] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [breakStartedAt, setBreakStartedAt] = useState(null)
  const [now, setNow] = useState(new Date())
  const [locationNotice, setLocationNotice] = useState(null)

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  const loadPunches = useCallback(async () => {
    if (!profile) return
    const weekStart = startOfWeek()
    const [{ data, error }, { data: siteRows }] = await Promise.all([
      supabase
        .from('punches')
        .select('*')
        .eq('employee_id', profile.id)
        .gte('clock_in', weekStart.toISOString())
        .order('clock_in', { ascending: true }),
      supabase.from('locations').select('*').eq('active', true),
    ])

    if (error) {
      console.error(error)
      return
    }
    setWeekPunches(data)
    setSites(siteRows ?? [])
    setOpenPunch(data.find((p) => !p.clock_out) ?? null)
  }, [profile])

  useEffect(() => {
    setLoading(true)
    loadPunches().finally(() => setLoading(false))
  }, [loadPunches])

  const todayMinutes = useMemo(() => {
    const dayStart = startOfDay()
    return weekPunches
      .filter((p) => new Date(p.clock_in) >= dayStart)
      .reduce((sum, p) => sum + punchMinutes(p, now), 0)
  }, [weekPunches, now])

  const weekMinutes = useMemo(
    () => weekPunches.reduce((sum, p) => sum + punchMinutes(p, now), 0),
    [weekPunches, now]
  )

  const liveSeconds = useMemo(() => {
    if (!openPunch) return 0
    const elapsedMs = now - new Date(openPunch.clock_in)
    const breakMs = (openPunch.break_minutes || 0) * 60000
    const activeBreakMs = breakStartedAt ? now - breakStartedAt : 0
    return Math.max(0, Math.floor((elapsedMs - breakMs - activeBreakMs) / 1000))
  }, [openPunch, now, breakStartedAt])

  // Off-site is a warning, never a block: the punch always saves, and HR sees
  // the flag on their dashboard.
  function describeMatch(match, verb) {
    if (match.offsite) {
      return `Clocked ${verb} off-site — nearest job site is ${match.location.name}, ${formatDistance(
        match.distance
      )} away.`
    }
    return null
  }

  async function handleClockIn() {
    setBusy(true)
    setLocationNotice(null)
    const location = await captureLocation()
    const match = matchJobSite(sites, location.lat, location.lng)
    const { data, error } = await supabase
      .from('punches')
      .insert({
        employee_id: profile.id,
        clock_in: new Date().toISOString(),
        in_lat: location.lat,
        in_lng: location.lng,
        in_address: location.address,
        in_location_id: match.locationId,
        in_offsite: match.offsite,
      })
      .select()
      .single()
    setBusy(false)
    if (error) {
      console.error(error)
      return
    }
    if (location.flagged) {
      setLocationNotice('Clocked in without location — permission was denied.')
    } else {
      setLocationNotice(describeMatch(match, 'in'))
    }
    setOpenPunch(data)
    setWeekPunches((prev) => [...prev, data])
  }

  async function handleClockOut() {
    if (!openPunch) return
    setBusy(true)
    setLocationNotice(null)

    let finalBreakMinutes = openPunch.break_minutes || 0
    if (breakStartedAt) {
      finalBreakMinutes += Math.round((new Date() - breakStartedAt) / 60000)
      setBreakStartedAt(null)
    }

    const location = await captureLocation()
    const match = matchJobSite(sites, location.lat, location.lng)
    const { data, error } = await supabase
      .from('punches')
      .update({
        clock_out: new Date().toISOString(),
        break_minutes: finalBreakMinutes,
        out_lat: location.lat,
        out_lng: location.lng,
        out_address: location.address,
        out_location_id: match.locationId,
        out_offsite: match.offsite,
      })
      .eq('id', openPunch.id)
      .select()
      .single()
    setBusy(false)
    if (error) {
      console.error(error)
      return
    }
    if (location.flagged) {
      setLocationNotice('Clocked out without location — permission was denied.')
    } else {
      setLocationNotice(describeMatch(match, 'out'))
    }
    setOpenPunch(null)
    setWeekPunches((prev) => prev.map((p) => (p.id === data.id ? data : p)))
  }

  async function handleEndBreak() {
    if (!breakStartedAt || !openPunch) return
    const addedMinutes = Math.round((new Date() - breakStartedAt) / 60000)
    const newBreakMinutes = (openPunch.break_minutes || 0) + addedMinutes
    setBreakStartedAt(null)
    const { data, error } = await supabase
      .from('punches')
      .update({ break_minutes: newBreakMinutes })
      .eq('id', openPunch.id)
      .select()
      .single()
    if (error) {
      console.error(error)
      return
    }
    setOpenPunch(data)
    setWeekPunches((prev) => prev.map((p) => (p.id === data.id ? data : p)))
  }

  if (loading) {
    return <div className="text-sm text-gray-500">Loading your clock…</div>
  }

  const onBreak = Boolean(breakStartedAt)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold">Hi {profile?.name?.split(' ')[0]}</h1>
        <p className="text-sm text-gray-500">Clock in when your shift starts, clock out when it ends.</p>
      </div>

      <div className="card flex flex-col items-center gap-5 p-8 text-center">
        <p className="text-sm font-medium uppercase tracking-wide text-gray-400">
          {openPunch ? (onBreak ? 'On break' : 'Currently clocked in') : 'Not clocked in'}
        </p>
        <p className="font-mono text-5xl font-semibold tabular-nums sm:text-6xl">
          {formatClock(liveSeconds)}
        </p>

        {openPunch && (
          <p className="flex items-center gap-1.5 text-xs text-gray-500">
            <IconMapPin size={14} />
            Started at {formatTime(openPunch.clock_in)}
            {openPunch.in_address ? ` near ${openPunch.in_address}` : openPunch.in_lat ? '' : ' — no location'}
          </p>
        )}

        {locationNotice && (
          <p className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-400">
            <IconAlertTriangle size={14} />
            {locationNotice}
          </p>
        )}

        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          {!openPunch ? (
            <button onClick={handleClockIn} disabled={busy} className="btn-primary px-8 py-3 text-base">
              <IconPlayerPlay size={18} />
              Clock in
            </button>
          ) : (
            <>
              {!onBreak ? (
                <button
                  onClick={() => setBreakStartedAt(new Date())}
                  disabled={busy}
                  className="btn-secondary px-6 py-3 text-base"
                >
                  <IconCoffee size={18} />
                  Start break
                </button>
              ) : (
                <button onClick={handleEndBreak} disabled={busy} className="btn-secondary px-6 py-3 text-base">
                  <IconCoffee size={18} />
                  End break
                </button>
              )}
              <button onClick={handleClockOut} disabled={busy || onBreak} className="btn-danger px-8 py-3 text-base">
                <IconPlayerStop size={18} />
                Clock out
              </button>
            </>
          )}
        </div>
        {onBreak && (
          <p className="text-xs text-gray-400">End your break before clocking out.</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-400">Today</p>
          <p className="mt-1 text-2xl font-semibold">{formatHours(todayMinutes)} hrs</p>
          <p className="text-xs text-gray-500">{formatDuration(todayMinutes)}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-400">This week</p>
          <p className="mt-1 text-2xl font-semibold">{formatHours(weekMinutes)} hrs</p>
          <p className="text-xs text-gray-500">{formatDuration(weekMinutes)}</p>
        </div>
      </div>
    </div>
  )
}
