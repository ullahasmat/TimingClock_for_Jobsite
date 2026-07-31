import { Link } from 'react-router-dom'
import {
  IconArrowRight,
  IconCalendarTime,
  IconClock,
  IconClockExclamation,
  IconMapPin,
  IconRoute,
  IconShieldLock,
  IconTicket,
} from '@tabler/icons-react'
import { useAuth } from '../context/AuthContext'
import ThemeToggle from '../components/ThemeToggle'
import PricingSection from '../components/landing/PricingSection'
import { TRIAL_DAYS } from '../lib/pricing'

const FEATURES = [
  {
    icon: IconMapPin,
    title: 'Location on every punch',
    body: 'Each clock-in and clock-out captures coordinates and a readable street address, so you always know where a shift started.',
  },
  {
    icon: IconRoute,
    title: 'Job-site geofencing',
    body: 'Define your sites and see at a glance whether a punch landed inside the radius or somewhere it should not have.',
  },
  {
    icon: IconCalendarTime,
    title: 'Weekly timesheets',
    body: 'Hours totalled per employee per week, with overtime flagged automatically and pay rates applied to give you the payroll number.',
  },
  {
    icon: IconClockExclamation,
    title: 'Missed-punch requests',
    body: 'Employees submit a correction with a required reason. HR approves or declines with their own reason, and the trail is kept on the punch.',
  },
  {
    icon: IconTicket,
    title: 'Join codes, not email setup',
    body: 'Share a code and your crew joins the right business in seconds. No mail server to configure and no invite links to chase.',
  },
  {
    icon: IconShieldLock,
    title: 'Your data stays yours',
    body: 'Every business is fully isolated at the database level, and HR and employees sign in through separate doors.',
  },
]

const STEPS = [
  {
    title: 'Create your business',
    body: 'Sign up, name the business, and you land in the HR dashboard as its first administrator.',
  },
  {
    title: 'Share the join code',
    body: 'Issue a code from the Team page. Employees enter it at signup and are attached to your business automatically.',
  },
  {
    title: 'Run the week',
    body: 'Your crew clocks in from their phones. You review the timesheet, handle correction requests, and export the totals.',
  },
]

const FAQS = [
  {
    q: 'Do employees need to install anything?',
    a: 'No. Timeclock runs in the browser on any phone, tablet, or laptop. Employees just open the link and clock in.',
  },
  {
    q: 'What counts as an employee for billing?',
    a: 'Anyone on your team who can clock in. HR administrators do not punch a clock and are not counted toward your seat limit.',
  },
  {
    q: 'Can I change plans later?',
    a: 'Yes. Move up or down at any time and your subscription is prorated for the rest of the billing period.',
  },
  {
    q: 'What happens when the trial ends?',
    a: `Your data stays put. Pick a plan to keep clocking in — nothing is deleted if you take a while to decide.`,
  },
  {
    q: 'Is location tracking always on?',
    a: 'Location is captured at the moment of a punch only. Timeclock never tracks anyone between clock-in and clock-out.',
  },
]

function Header({ signedIn }) {
  return (
    <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/85 backdrop-blur dark:border-gray-800 dark:bg-gray-950/85">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-600 text-white">
            <IconClock size={18} />
          </div>
          <span className="text-base font-semibold">Timeclock</span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {[
            ['Features', '#features'],
            ['How it works', '#how-it-works'],
            ['Pricing', '#pricing'],
            ['FAQ', '#faq'],
          ].map(([label, href]) => (
            <a
              key={href}
              href={href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {signedIn ? (
            <Link to="/app" className="btn-primary">
              Open app
            </Link>
          ) : (
            <>
              <Link to="/login" className="btn-secondary hidden sm:inline-flex">
                Sign in
              </Link>
              <Link to="/signup" className="btn-primary">
                Start free
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

function Hero({ signedIn }) {
  return (
    <section className="px-4 py-20 sm:px-6 lg:py-28">
      <div className="mx-auto max-w-3xl text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-accent-200 bg-accent-50 px-3 py-1 text-xs font-semibold text-accent-700 dark:border-accent-900 dark:bg-accent-900/30 dark:text-accent-300">
          {TRIAL_DAYS}-day free trial · No credit card
        </span>

        <h1 className="mt-6 text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
          Know exactly who is on the clock.
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-lg text-gray-600 dark:text-gray-400">
          Timeclock is a time clock for small teams that actually shows up on site. Every punch
          carries a location, every week adds up to a payroll number, and every missed punch has a
          paper trail.
        </p>

        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          {signedIn ? (
            <Link to="/app" className="btn-primary w-full px-6 py-3 text-base sm:w-auto">
              Open your dashboard
              <IconArrowRight size={18} />
            </Link>
          ) : (
            <>
              <Link to="/signup" className="btn-primary w-full px-6 py-3 text-base sm:w-auto">
                Start free trial
                <IconArrowRight size={18} />
              </Link>
              <a href="#pricing" className="btn-secondary w-full px-6 py-3 text-base sm:w-auto">
                See monthly pricing
              </a>
            </>
          )}
        </div>

        <dl className="mx-auto mt-16 grid max-w-2xl grid-cols-1 gap-8 sm:grid-cols-3">
          {[
            ['Under 2 min', 'to set up your business'],
            ['Every punch', 'stamped with a location'],
            ['One flat fee', 'billed monthly, cancel any time'],
          ].map(([value, label]) => (
            <div key={label}>
              <dt className="text-2xl font-bold text-accent-600 dark:text-accent-400">{value}</dt>
              <dd className="mt-1 text-sm text-gray-600 dark:text-gray-400">{label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

function Features() {
  return (
    <section
      id="features"
      className="scroll-mt-20 border-t border-gray-200 py-20 dark:border-gray-800"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-accent-600 dark:text-accent-400">
            Features
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Built for crews that work off-site
          </h2>
          <p className="mt-4 text-lg text-gray-600 dark:text-gray-400">
            Everything you need to trust the hours you are paying for.
          </p>
        </div>

        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <div key={title} className="card p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-50 text-accent-600 dark:bg-accent-900/30 dark:text-accent-400">
                <Icon size={20} />
              </div>
              <h3 className="mt-4 font-semibold">{title}</h3>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-20 border-t border-gray-200 py-20 dark:border-gray-800"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-accent-600 dark:text-accent-400">
            How it works
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Running by lunchtime
          </h2>
        </div>

        <ol className="mt-14 grid gap-6 lg:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="card p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-600 text-sm font-bold text-white">
                {index + 1}
              </span>
              <h3 className="mt-4 font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 border-t border-gray-200 py-20 dark:border-gray-800">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <h2 className="text-center text-3xl font-bold tracking-tight sm:text-4xl">
          Questions, answered
        </h2>

        <div className="mt-12 divide-y divide-gray-200 dark:divide-gray-800">
          {FAQS.map(({ q, a }) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {q}
                <span className="shrink-0 text-xl text-gray-400 transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}

function FinalCta({ signedIn }) {
  if (signedIn) return null
  return (
    <section className="border-t border-gray-200 py-20 dark:border-gray-800">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="rounded-2xl bg-accent-600 px-6 py-14 text-center">
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Start tracking hours today
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-accent-50">
            Free for {TRIAL_DAYS} days. Set up your business, invite your crew, and see your first
            timesheet before the week is out.
          </p>
          <Link
            to="/signup"
            className="btn mt-8 bg-white px-6 py-3 text-base text-accent-700 hover:bg-accent-50"
          >
            Create your business
            <IconArrowRight size={18} />
          </Link>
        </div>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-gray-200 py-10 dark:border-gray-800">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm text-gray-500 sm:flex-row sm:px-6">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-accent-600 text-white">
            <IconClock size={14} />
          </div>
          <span>© {new Date().getFullYear()} Timeclock</span>
        </div>

        <div className="flex items-center gap-5">
          <a href="#pricing" className="hover:text-gray-900 dark:hover:text-gray-200">
            Pricing
          </a>
          <Link to="/login" className="hover:text-gray-900 dark:hover:text-gray-200">
            Employee sign in
          </Link>
          <Link to="/hr/login" className="hover:text-gray-900 dark:hover:text-gray-200">
            HR sign in
          </Link>
        </div>
      </div>
    </footer>
  )
}

export default function Landing() {
  const { session } = useAuth()
  const signedIn = Boolean(session)

  return (
    <div className="min-h-screen">
      <Header signedIn={signedIn} />
      <main>
        <Hero signedIn={signedIn} />
        <Features />
        <HowItWorks />
        <PricingSection />
        <Faq />
        <FinalCta signedIn={signedIn} />
      </main>
      <Footer />
    </div>
  )
}
