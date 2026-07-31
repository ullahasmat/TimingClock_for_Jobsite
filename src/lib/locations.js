// Job-site matching for punches. A punch is attributed to the nearest active site
// it falls inside; if sites exist but none match, the punch is flagged off-site.

const EARTH_RADIUS_M = 6371000

export function distanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a))
}

export function formatDistance(meters) {
  if (meters == null) return '—'
  if (meters < 1000) return `${Math.round(meters)}m`
  return `${(meters / 1000).toFixed(1)}km`
}

/**
 * Resolves a captured position against the org's job sites.
 *
 * Returns { locationId, location, distance, offsite }. `offsite` is only ever true
 * when sites are actually configured and the position landed outside all of them —
 * a business with no sites set up, or a punch with no GPS, is never flagged.
 */
export function matchJobSite(locations, lat, lng) {
  const none = { locationId: null, location: null, distance: null, offsite: false }
  if (lat == null || lng == null) return none

  const active = (locations || []).filter((l) => l.active !== false)
  if (active.length === 0) return none

  let nearest = null
  let nearestDistance = Infinity
  for (const site of active) {
    const d = distanceMeters(lat, lng, site.lat, site.lng)
    if (d < nearestDistance) {
      nearest = site
      nearestDistance = d
    }
  }

  const withinRadius = nearestDistance <= (nearest.radius_m ?? 150)
  return {
    locationId: withinRadius ? nearest.id : null,
    location: nearest,
    distance: nearestDistance,
    offsite: !withinRadius,
  }
}
