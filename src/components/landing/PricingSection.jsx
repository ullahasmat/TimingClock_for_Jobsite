import { useState } from 'react'
import { Link } from 'react-router-dom'
import { IconCheck } from '@tabler/icons-react'
import {
  BILLING_CYCLES,
  PLANS,
  TRIAL_DAYS,
  annualTotal,
  priceFor,
  savingsFor,
} from '../../lib/pricing'

export default function PricingSection() {
  const [cycle, setCycle] = useState('monthly')

  return (
    <section id="pricing" className="scroll-mt-20 border-t border-gray-200 py-20 dark:border-gray-800">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-accent-600 dark:text-accent-400">
            Pricing
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            One monthly subscription. Every feature.
          </h2>
          <p className="mt-4 text-lg text-gray-600 dark:text-gray-400">
            Flat monthly pricing by team size — no per-punch fees and no setup cost. Start with a{' '}
            {TRIAL_DAYS}-day free trial and cancel any time.
          </p>
        </div>

        {/* Monthly is the default; annual is the discount, not the headline. */}
        <div className="mt-10 flex justify-center">
          <div
            role="tablist"
            aria-label="Billing cycle"
            className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white p-1 dark:border-gray-800 dark:bg-gray-900"
          >
            {BILLING_CYCLES.map((option) => {
              const isActive = cycle === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setCycle(option.id)}
                  className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-accent-600 text-white'
                      : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
                  }`}
                >
                  {option.label}
                  {option.note && (
                    <span
                      className={`ml-2 hidden text-xs font-semibold sm:inline ${
                        isActive ? 'text-accent-100' : 'text-accent-600 dark:text-accent-400'
                      }`}
                    >
                      {option.note}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`card relative flex flex-col p-6 ${
                plan.featured ? 'ring-2 ring-accent-500 lg:-mt-4 lg:mb-4' : ''
              }`}
            >
              {plan.featured && (
                <span className="absolute -top-3 left-6 rounded-full bg-accent-600 px-3 py-1 text-xs font-semibold text-white">
                  Most popular
                </span>
              )}

              <h3 className="text-lg font-semibold">{plan.name}</h3>
              <p className="mt-1 min-h-10 text-sm text-gray-600 dark:text-gray-400">{plan.tagline}</p>

              <div className="mt-5 flex items-baseline gap-1">
                <span className="text-4xl font-bold tracking-tight">${priceFor(plan, cycle)}</span>
                <span className="text-sm text-gray-500">/month</span>
              </div>

              <p className="mt-1 text-xs text-gray-500">
                {cycle === 'annual'
                  ? `Billed yearly at $${annualTotal(plan)} — save $${savingsFor(plan)}`
                  : 'Billed monthly'}
              </p>

              <p className="mt-4 text-sm font-medium text-gray-700 dark:text-gray-300">{plan.seats}</p>

              <ul className="mt-4 flex-1 space-y-2.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2.5 text-sm text-gray-600 dark:text-gray-400">
                    <IconCheck
                      size={18}
                      className="mt-px shrink-0 text-accent-600 dark:text-accent-400"
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <Link
                to="/signup"
                className={`${plan.featured ? 'btn-primary' : 'btn-secondary'} mt-6 w-full`}
              >
                {plan.cta}
              </Link>
            </div>
          ))}
        </div>

        <p className="mt-8 text-center text-sm text-gray-500">
          All plans include the full feature set. No credit card required to start your trial.
        </p>
      </div>
    </section>
  )
}
