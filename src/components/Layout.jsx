import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  IconCalendarTime,
  IconClock,
  IconClockExclamation,
  IconLayoutDashboard,
  IconLogout,
  IconMapPin,
  IconUsers,
} from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import ThemeToggle from './ThemeToggle'

// HR never clocks in, so the two employee tools are mutually exclusive with the
// HR tools rather than shared.
const NAV_ITEMS = [
  { to: '/clock', label: 'My clock', icon: IconClock, role: 'employee' },
  { to: '/timecard', label: 'Timecard', icon: IconCalendarTime, role: 'employee' },
  { to: '/dashboard', label: 'Dashboard', icon: IconLayoutDashboard, role: 'hr' },
  { to: '/requests', label: 'Requests', icon: IconClockExclamation, role: 'hr' },
  { to: '/team', label: 'Team', icon: IconUsers, role: 'hr' },
  { to: '/sites', label: 'Job sites', icon: IconMapPin, role: 'hr' },
]

export default function Layout({ children }) {
  const { profile, organization, signOut } = useAuth()
  const navigate = useNavigate()
  const routeLocation = useLocation()
  const isHr = profile?.role === 'hr'
  const [pendingRequests, setPendingRequests] = useState(0)

  // Re-count on navigation so the badge clears once HR works through the queue.
  useEffect(() => {
    if (!isHr) return
    let active = true
    supabase
      .from('punch_corrections')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending')
      .then(({ count }) => {
        if (active) setPendingRequests(count ?? 0)
      })
    return () => {
      active = false
    }
  }, [isHr, routeLocation.pathname])

  async function handleSignOut() {
    // Read the role before signing out — profile is null by the time signOut resolves.
    const target = isHr ? '/hr/login' : '/login'
    await signOut()
    navigate(target)
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-600 text-white">
              <IconClock size={18} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold leading-tight">
                {organization?.name || 'Timeclock'}
              </p>
              {organization?.name && (
                <p className="hidden text-xs leading-tight text-gray-500 sm:block">Timeclock</p>
              )}
            </div>
          </div>

          <nav className="flex items-center gap-0.5">
            {NAV_ITEMS.filter((item) => item.role === profile?.role).map(
              ({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={label}
                  className={({ isActive }) =>
                    `flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium lg:px-3 ${
                      isActive
                        ? 'bg-accent-50 text-accent-700 dark:bg-accent-900/30 dark:text-accent-300'
                        : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
                    }`
                  }
                >
                  <span className="relative">
                    <Icon size={16} />
                    {to === '/requests' && pendingRequests > 0 && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold leading-none text-white">
                        {pendingRequests}
                      </span>
                    )}
                  </span>
                  <span className="hidden lg:inline">{label}</span>
                </NavLink>
              )
            )}
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            {profile && (
              <div className="hidden text-right sm:block">
                <p className="text-sm font-medium leading-tight">{profile.name}</p>
                <p className="text-xs capitalize leading-tight text-gray-500">{profile.role}</p>
              </div>
            )}
            <button type="button" onClick={handleSignOut} className="btn-secondary !px-2 !py-2" title="Sign out">
              <IconLogout size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  )
}
