// Captures a single point-in-time location for a punch. No continuous tracking.

export function getCurrentPosition(options = { enableHighAccuracy: true, timeout: 8000 }) {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      resolve({ granted: false, lat: null, lng: null })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          granted: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        })
      },
      () => {
        resolve({ granted: false, lat: null, lng: null })
      },
      options
    )
  })
}

// Reverse-geocodes via OpenStreetMap's Nominatim public API (no key required).
export async function reverseGeocode(lat, lng) {
  if (lat == null || lng == null) return null
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16`,
      { headers: { Accept: 'application/json' } }
    )
    if (!res.ok) return null
    const data = await res.json()
    return data?.display_name || null
  } catch {
    return null
  }
}

// Captures location + address for a punch. Always resolves, never throws.
export async function captureLocation() {
  const { granted, lat, lng } = await getCurrentPosition()
  if (!granted) {
    return { lat: null, lng: null, address: null, flagged: true }
  }
  const address = await reverseGeocode(lat, lng)
  return { lat, lng, address, flagged: false }
}
