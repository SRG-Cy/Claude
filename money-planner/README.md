# Spendable

A pay-period budgeting app: one number, "what can I spend today", worked out from your bank balance,
bills due before payday, goal contributions and debt payments.

## Try it

You need Node.js 20.9 or newer (developed and tested on Node 22) and git.

```
git clone https://github.com/SRG-Cy/Claude.git
cd Claude/money-planner
npm install
npm run dev
```

Open http://localhost:3000 and press "Try it with sample data". Everything is saved in your browser only.
Exchange rates need an internet connection; offline, the app keeps working in your home currency.

## Open source release checklist

Before publishing, this must be done (see `tests/fixtures/demoSample.ts` for why it is a separate step):

1. Replace the app's sample data (`src/lib/seed/sample.ts`) with original names and figures. Unit tests are
   already independent of it (they use `tests/fixtures/demoSample.ts`, which is for tests only).
2. Reword the few user-facing phrases that are close to the reference demo's (the welcome headline, the
   "Safe to spend" / "Coming up" / "Money in the bank" card titles, the quick-add placeholder), and pick an original product name.
3. Update the browser checks in `e2e/run.js`, which assert the sample's numbers, and run everything again.
4. Move this folder to its own repository.

## Status: Phase 2 (feature complete except accounts and sync)

Working: Overview (safe to spend, daily allowance, quick-add, coming up, balance chart, budgets, goals, latest),
Spending (search, filter by budget, recategorise, remove), Bills (add, repeat monthly, mark paid, overdue),
Budgets (limits, +/-, move money, add/delete), Goals (contribute, per-payday, add/delete), Settings, and a
first-run setup or sample data. Amounts can be shown in USD, EUR or INR with daily exchange rates, and you can
type your own rate. Data is saved in the browser (localStorage). Payday is processed automatically: income arrives,
goals and debts are paid from the bank.

Phase 2 added: Debts (payoff dates, interest, which to pay first, a "what if I paid more?" slider, pay now), Reports (6-month
chart, share of pay kept, month by month with a breakdown, own and owe), a "what if I saved more?" slider on Goals, and
restore from a JSON backup. The sample data now has five months of history so Reports has something to show.

Not built yet: accounts and sync, a PWA with reminders, goal images, CSV import.

## The look

"Floating layers": raised cards, sunken fields and a stack of three cards (bank, held back, safe to spend) as the
Overview hero. It comes in a dark and a light theme; the first visit follows the system setting and the toggle in the
header remembers the choice (`spendable_theme` in localStorage).

All of it lives in `src/app/globals.css`: the colours and shadows are CSS variables per theme, and the Tailwind `zinc`
greys are re-tinted there, so changing the look means editing that one file (plus `Nav.tsx` and the hero in
`src/app/page.tsx` for structure). Chart colours follow the theme through the `.chart` rules there.

## Rules worth knowing

- All engine math is integer minor units (cents/paise) of the home currency.
- A transaction keeps the amount and currency as typed. Its home-currency value is locked at entry
  time and is never recomputed when rates change.
- A payday that is today counts as already received. A bill dated on payday is paid from the new pay.
- Rates come from Frankfurter, falling back to open.er-api.com. Google Finance has no public API.
  The providers are written from their public docs and have not been called live yet.

## How it is tested

- `npm test`: unit and property tests (engine, currency, input parsing, reducer, storage). Example-based, plus property-based (fast-check) tests that throw hundreds of random
  schedules, amounts and rates at the engine and check rules that must always hold.
- `npm run oracle`: cross-checks 4,000 random payday / pay-period / recurring-bill cases against Python's
  `dateutil` (needs `python3` with `python-dateutil`).
- `npm run e2e` (after `npm run build && npm start`): drives the real app in Chromium with mocked exchange rates
  (`LIVE=1` calls the real providers). `npm run a11y`: axe-core audit of every page, phone and desktop, light and dark.
  `npm run e2e:deep`: hostile text, two tabs, 2,000 payments, a 320 px screen, 200% text, full storage, double clicks. `npm run e2e:tz`: "today" across 13 time zone and daylight-saving cases, checked against the time-zone database. `npm run e2e:look`: the theme toggle, the phone "More" menu, the hero stack, and that the floating nav never hides the end of a page. All need Playwright.
- `npm run mutate`: breaks the code in deliberate ways (47 before Phase 2; the Phase 2 additions are listed in scripts/mutate.py), one at a time; every one must make the tests fail.
  Run it on a green suite only.
- `npm run coverage`, `npm run live-rates` (calls the real rate providers; needs internet).

## Behaviour worth knowing

- An unpaid bill whose date has passed in the current pay period counts against safe-to-spend and shows as overdue.
  Recording a bill with a past date defaults to "already paid" so it does not.
- Amounts you type in a form are read in the currency currently shown. Payments keep the currency you typed.
- Switching your home currency converts everything once at today's rate; payments keep what you typed.
- Deleting a goal returns what was saved in it to the bank.
- Two tabs stay in step: a change in one shows in the other.
- Double-clicking a destructive or "Mark paid" button acts once, because the next row slides under the pointer after the first click.
- CSV export prefixes text that starts with = + - @ so a spreadsheet cannot run it as a formula.

## Known gaps

- `debtPayoff` assumes 12 periods a year unless the caller passes `periodsPerYear(frequency)` (the rollover and the Debts page do). A payoff longer than 1,200 paydays is reported as "never".
- Reports count pay from when tracking began using your *current* pay amount, so a pay rise is not reflected in past months. A month in progress always looks better than it will end up.
- No plausibility check on fetched rates (a provider returning INR 8500 per USD would be accepted).
- No weekend/holiday shift for paydays. A bill is dated on one day of the month; there is no "last day" rule beyond clamping.
- Data lives only in one browser. Download a JSON copy from Settings; there is no import yet.

## Commands

```
npm run dev        # http://localhost:3000
npm test           # engine + currency tests
npm run typecheck
npm run lint
npm run build
```
