import { balanceAsOf, isNegativeKind } from './money';
import type { TransactionKind } from './types';

/** Must match savings_est_pct_range in the database. */
const MAX_PCT = 20;
/** A suggestion appears once this many days have passed since the last known value. */
const MIN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// Dates are compared as UTC midnights so daylight-saving changes never add or drop a day.
const toUTC = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const daysBetween = (from: string, to: string) => Math.round((toUTC(to) - toUTC(from)) / DAY_MS);

export function addDaysISO(iso: string, days: number): string {
  return new Date(toUTC(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Yearly rate typed by the user, e.g. "4.1" or "4.1%". Empty means the estimate is off. */
export function parseAnnualPct(input: string): { ok: true; pct: number | null } | { ok: false; error: string } {
  const raw = input.trim();
  if (raw === '') return { ok: true, pct: null };
  const m = /^(\d{1,2}(?:\.\d{1,2})?)\s*%?$/.exec(raw);
  const pct = m ? Number(m[1]) : 0;
  if (pct <= 0 || pct > MAX_PCT) return { ok: false, error: `נא להזין אחוז בין 0.01 ל-${MAX_PCT}, למשל 4.1` };
  return { ok: true, pct };
}

export type EstimateStatus =
  /** Nothing to earn on. */
  | { state: 'idle' }
  | { state: 'waiting'; nextOn: string }
  | {
      state: 'due';
      /** The date the value was last known; the estimate covers the days since then. */
      anchor: string;
      balanceAgorot: number;
      newValueAgorot: number;
      deltaAgorot: number;
    };

/**
 * Estimated growth since the value was last known: the day the estimate was turned on, or the
 * latest revaluation after it (an applied estimate is also a revaluation). Compounds by days;
 * deposits and withdrawals count from their own date.
 */
export function estimateStatus({
  pct,
  from,
  transactions,
  today,
}: {
  pct: number;
  from: string;
  transactions: readonly { kind: TransactionKind; amount_agorot: number; occurred_on: string }[];
  today: string;
}): EstimateStatus {
  const signed = (t: { kind: TransactionKind; amount_agorot: number }) =>
    isNegativeKind(t.kind) ? -t.amount_agorot : t.amount_agorot;
  const balanceAgorot = transactions.reduce((sum, t) => sum + signed(t), 0);
  if (balanceAgorot <= 0) return { state: 'idle' };

  const anchor = transactions
    .filter((t) => t.kind === 'gain' || t.kind === 'loss')
    .reduce((latest, t) => (t.occurred_on > latest ? t.occurred_on : latest), from);
  if (daysBetween(anchor, today) < MIN_DAYS) return { state: 'waiting', nextOn: addDaysISO(anchor, MIN_DAYS) };

  const grow = (value: number, days: number) => value * Math.pow(1 + pct / 100, Math.max(days, 0) / 365);
  let value = balanceAsOf(transactions, anchor);
  let recorded = value;
  let at = anchor;
  const later = transactions
    .filter((t) => t.occurred_on > anchor)
    .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on));
  for (const t of later) {
    const on = t.occurred_on < today ? t.occurred_on : today;
    // Emptied on an earlier day: whatever it earned left with the money.
    if (recorded === 0 && on > at) value = 0;
    value = grow(value, daysBetween(at, on)) + signed(t);
    recorded += signed(t);
    at = on;
  }
  const newValueAgorot = Math.round(grow(value, daysBetween(at, today)));
  const deltaAgorot = newValueAgorot - balanceAgorot;
  if (deltaAgorot <= 0) return { state: 'idle' };
  return { state: 'due', anchor, balanceAgorot, newValueAgorot, deltaAgorot };
}

/**
 * Which estimate columns a saving form should write; only a real change is sent.
 * `initial` is the estimate as it was when the form opened.
 */
export function estimateFieldsToSave(
  initial: { pct: number; from: string } | null,
  pct: number | null,
  typeSupportsEstimate: boolean,
  today: string,
): { est_annual_pct?: number | null; est_from?: string | null } {
  const target = typeSupportsEstimate ? pct : null;
  if (target === (initial?.pct ?? null)) return {};
  if (target === null) return { est_annual_pct: null, est_from: null };
  // Turning it on assumes the current balance is right as of today.
  return { est_annual_pct: target, est_from: initial?.from ?? today };
}
