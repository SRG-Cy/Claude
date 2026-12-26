// All engine math is done in integer MINOR units (cents / paise) of the HOME currency.
export type CurrencyCode = "USD" | "EUR" | "INR";
export type ISODate = string; // "YYYY-MM-DD"

export interface Money {
  minor: number; // integer minor units of `currency`
  currency: CurrencyCode;
}

export type Frequency = "weekly" | "biweekly" | "monthly";

export interface PaySchedule {
  /** A known payday (any past or future one). The cadence is derived from it. */
  anchor: ISODate;
  frequency: Frequency;
  income: number; // home minor units per payday
}

export interface Transaction {
  id: string;
  date: ISODate;
  name: string;
  category: string;
  /** The amount exactly as the user entered it. Never rewritten. */
  amount: Money;
  /** Home-currency value, locked at entry time using that day's rate. */
  homeMinor: number;
}

export interface Bill {
  id: string;
  name: string;
  amount: number; // home minor
  dueDate: ISODate; // first occurrence; monthly bills repeat on this day of month
  recurring: boolean;
  paidOn: ISODate[]; // occurrence dates that were marked paid
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  perPayday: number;
  image?: string;
}

export interface Debt {
  id: string;
  name: string;
  balance: number;
  /** Annual percentage rate, e.g. 19 for 19%. */
  apr: number;
  perPayday: number;
}

export interface Budget {
  category: string;
  limit: number; // per pay period, home minor
}

export interface ManualRate {
  from: CurrencyCode;
  to: CurrencyCode;
  perOne: number; // how many `to` per 1 `from`
}

export interface PlannerState {
  homeCurrency: CurrencyCode;
  displayCurrency: CurrencyCode;
  bank: number; // home minor
  pay: PaySchedule;
  transactions: Transaction[];
  bills: Bill[];
  goals: Goal[];
  debts: Debt[];
  budgets: Budget[];
  /** The last date paydays were processed up to (income received, goals and debts paid). */
  lastRollover: ISODate;
  /** The day tracking began. Reports never show months before it. Older saves may lack it. */
  startedOn?: ISODate;
  manualRate?: ManualRate;
}
