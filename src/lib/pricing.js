// Subscription plans shown on the public marketing page.
//
// These are display-only: nothing here is wired to a payment processor yet, so
// editing a number changes the marketing page and nothing else. When billing is
// added, each plan should carry the processor's price ID alongside `priceId`.
//
// `annual` is the per-month price when billed yearly (two months free, rounded
// to a whole dollar) — stored rather than computed so the rounding is visible.

export const BILLING_CYCLES = [
  { id: 'monthly', label: 'Monthly' },
  { id: 'annual', label: 'Annual', note: '2 months free' },
]

export const PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For a single crew finding its feet.',
    monthly: 29,
    annual: 24,
    priceId: null,
    seats: 'Up to 10 employees',
    featured: false,
    cta: 'Start free trial',
    features: [
      'Clock in and out with GPS on every punch',
      'Weekly timesheets with overtime flags',
      'Invite employees with a join code',
      '1 job site',
      'Email support',
    ],
  },
  {
    id: 'team',
    name: 'Team',
    tagline: 'For growing businesses running several crews.',
    monthly: 79,
    annual: 66,
    priceId: null,
    seats: 'Up to 50 employees',
    featured: true,
    cta: 'Start free trial',
    features: [
      'Everything in Starter',
      'Unlimited job sites with geofencing',
      'Missed-punch correction requests',
      'Per-employee pay rates and payroll totals',
      'Punch-level audit trail',
      'Priority support',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    tagline: 'For multi-location operations.',
    monthly: 149,
    annual: 124,
    priceId: null,
    seats: 'Unlimited employees',
    featured: false,
    cta: 'Start free trial',
    features: [
      'Everything in Team',
      'Unlimited employees and locations',
      'Separate HR and employee sign-in doors',
      'Multiple HR administrators',
      'Dedicated onboarding',
    ],
  },
]

export const TRIAL_DAYS = 14

// Price for the selected cycle. Always a per-month figure — the annual plan is
// presented as "$X /month, billed yearly" rather than a single large number.
export function priceFor(plan, cycle) {
  return cycle === 'annual' ? plan.annual : plan.monthly
}

// What the yearly charge actually comes to, for the fine print under the price.
export function annualTotal(plan) {
  return plan.annual * 12
}

export function savingsFor(plan) {
  return plan.monthly * 12 - annualTotal(plan)
}
