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

## Commands

```
npm run dev        # http://localhost:3000
npm test           # engine + currency tests
npm run typecheck
npm run lint
npm run build
```
