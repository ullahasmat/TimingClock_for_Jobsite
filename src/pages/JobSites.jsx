import { useCallback, useEffect, useState } from 'react'
import { IconCurrentLocation, IconMapPin, IconPlus, IconTrash } from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import { captureLocation } from '../lib/geolocation'

const EMPTY_FORM = { name: '', address: '', lat: '', lng: '', radius_m: '150' }

export default function JobSites() {
  const { profile } = useAuth()
  const [sites, setSites] = useState([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [loading, setLoading] = useState(true)
  const [locating, setLocating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const loadSites = useCallback(async () => {
    const { data, error: loadError } = await supabase.from('locations').select('*').order('name')
    if (loadError) console.error(loadError)
    setSites(data ?? [])
  }, [])

  useEffect(() => {
    setLoading(true)
    loadSites().finally(() => setLoading(false))
  }, [loadSites])

  async function handleUseCurrentLocation() {
    setLocating(true)
    setError(null)
    const location = await captureLocation()
    setLocating(false)
    if (location.flagged) {
      setError('Could not read your location — allow location access, or type the coordinates in.')
      return
    }
    setForm((prev) => ({
      ...prev,
      lat: String(location.lat),
      lng: String(location.lng),
      address: prev.address || location.address || '',
    }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)

    const lat = Number(form.lat)
    const lng = Number(form.lng)
    const radius = Number(form.radius_m)
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setError('Latitude must be between -90 and 90.')
      return
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      setError('Longitude must be between -180 and 180.')
      return
    }
    if (!Number.isFinite(radius) || radius <= 0) {
      setError('Radius must be greater than zero.')
      return
    }

    setSaving(true)
    const { data, error: insertError } = await supabase
      .from('locations')
      .insert({
        org_id: profile.org_id,
        name: form.name.trim(),
        address: form.address.trim() || null,
        lat,
        lng,
        radius_m: Math.round(radius),
      })
      .select()
      .single()
    setSaving(false)

    if (insertError) {
      setError(insertError.message)
      return
    }
    setSites((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)))
    setForm(EMPTY_FORM)
  }

  async function handleDelete(id) {
    const { error: deleteError } = await supabase.from('locations').delete().eq('id', id)
    if (deleteError) {
      setError(deleteError.message)
      return
    }
    setSites((prev) => prev.filter((s) => s.id !== id))
  }

  async function handleRadiusBlur(id, value) {
    const radius = Math.round(Number(value))
    if (!Number.isFinite(radius) || radius <= 0) return
    const { error: updateError } = await supabase.from('locations').update({ radius_m: radius }).eq('id', id)
    if (updateError) setError(updateError.message)
  }

  if (loading) return <div className="text-sm text-gray-500">Loading job sites…</div>

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold">Job sites</h1>
        <p className="text-sm text-gray-500">
          Punches are matched to the nearest site. Anyone clocking in or out beyond every site's
          radius is still recorded, but flagged as off-site.
        </p>
      </div>

      <div className="card p-6">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <IconPlus size={16} />
          Add a job site
        </h2>
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="siteName">
              Site name
            </label>
            <input
              id="siteName"
              type="text"
              required
              className="input"
              placeholder="Main warehouse"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="siteAddress">
              Address <span className="font-normal text-gray-400">(optional)</span>
            </label>
            <input
              id="siteAddress"
              type="text"
              className="input"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="siteLat">
                Latitude
              </label>
              <input
                id="siteLat"
                type="number"
                step="any"
                required
                className="input tabular-nums"
                value={form.lat}
                onChange={(e) => setForm({ ...form, lat: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="siteLng">
                Longitude
              </label>
              <input
                id="siteLng"
                type="number"
                step="any"
                required
                className="input tabular-nums"
                value={form.lng}
                onChange={(e) => setForm({ ...form, lng: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="siteRadius">
              Radius (metres)
            </label>
            <input
              id="siteRadius"
              type="number"
              min="1"
              step="10"
              required
              className="input tabular-nums"
              value={form.radius_m}
              onChange={(e) => setForm({ ...form, radius_m: e.target.value })}
            />
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2 dark:bg-red-950/40 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="button" onClick={handleUseCurrentLocation} disabled={locating} className="btn-secondary">
              <IconCurrentLocation size={16} />
              {locating ? 'Locating…' : 'Use my current location'}
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving…' : 'Add site'}
            </button>
          </div>
        </form>
      </div>

      <div className="card overflow-hidden">
        {sites.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-gray-500">
            No job sites yet. Until you add one, punches are never flagged as off-site.
          </p>
        ) : (
          <ul>
            {sites.map((site) => (
              <li
                key={site.id}
                className="flex items-center justify-between gap-4 border-b border-gray-100 px-4 py-3 last:border-0 dark:border-gray-800"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <IconMapPin size={14} className="shrink-0 text-accent-600" />
                    {site.name}
                  </p>
                  <p className="truncate text-xs text-gray-500">
                    {site.address || `${site.lat.toFixed(5)}, ${site.lng.toFixed(5)}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <label className="flex items-center gap-1 text-xs text-gray-500">
                    <input
                      type="number"
                      min="1"
                      step="10"
                      defaultValue={site.radius_m}
                      onBlur={(e) => handleRadiusBlur(site.id, e.target.value)}
                      className="input w-20 !py-1 text-right tabular-nums"
                    />
                    m
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDelete(site.id)}
                    className="btn-secondary !px-2 !py-1.5"
                    title="Delete site"
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
