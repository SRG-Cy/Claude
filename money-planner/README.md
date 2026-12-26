# Money Planner

A pay-period budgeting app: one number, "what can I spend today", worked out from your bank balance,
bills due before payday, goal contributions and debt payments.

## Status: Phase 0 (foundation)

- Next.js + TypeScript + Tailwind app shell with the seven tabs (only Overview shows real numbers).
- `src/lib/engine`: pure, tested calculation engine (pay periods, recurring bills, safe to spend,
  daily allowance, status, balance projection, budget usage, goal and debt timelines).
- `src/lib/currency`: USD / EUR / INR money type, formatting, conversion, daily rate fetching with
  cache and offline fallback, manual rate override.
- `src/lib/seed/sample.ts`: sample data that reproduces the reference demo ($594 safe, about $42/day).

## Rules worth knowing

- All engine math is integer minor units (cents/paise) of the home currency.
- A transaction keeps the amount and currency as typed. Its home-currency value is locked at entry
  time and is never recomputed when rates change.
- A payday that is today counts as already received. A bill dated on payday is paid from the new pay.
- Rates come from Frankfurter, falling back to open.er-api.com. Google Finance has no public API.
  The providers are written from their public docs and have not been called live yet.

## How it is tested

- `npm test`: 72 tests. Example-based, plus property-based (fast-check) tests that throw hundreds of random
  schedules, amounts and rates at the engine and check rules that must always hold.
- `npm run oracle`: cross-checks 4,000 random payday / pay-period / recurring-bill cases against Python's
  `dateutil` (needs `python3` with `python-dateutil`).
- `npm run mutate`: breaks the code in 20 deliberate ways, one at a time; every one must make the tests fail.
  Run it on a green suite only.
- `npm run coverage`, `npm run live-rates` (calls the real rate providers; needs internet).

## Known gaps (decide in Phase 1)

- An unpaid bill whose date has already passed is ignored by safe-to-spend. Probably it should still count.
- Inputs are not validated: "2026-02-31" silently becomes March 3, a NaN balance gives a NaN result, and a
  negative APR gives negative interest. Forms must validate before data reaches the engine.
- `debtPayoff` assumes 12 periods a year unless the caller passes `periodsPerYear(frequency)`.
- No plausibility check on fetched rates (a provider returning INR 8500 per USD would be accepted).
- No weekend/holiday shift for paydays.

## Commands

```
npm run dev        # http://localhost:3000
npm test           # engine + currency tests
npm run typecheck
npm run lint
npm run build
```
