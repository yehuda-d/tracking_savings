import { estimateFieldsToSave, estimateStatus, parseAnnualPct } from '../estimate';
import type { TransactionKind } from '../types';

const tx = (kind: TransactionKind, amount_agorot: number, occurred_on: string) => ({ kind, amount_agorot, occurred_on });

describe('parseAnnualPct', () => {
  it('treats empty as off', () => {
    expect(parseAnnualPct('')).toEqual({ ok: true, pct: null });
    expect(parseAnnualPct('  ')).toEqual({ ok: true, pct: null });
  });
  it('accepts up to two decimals, with or without %', () => {
    expect(parseAnnualPct('4')).toEqual({ ok: true, pct: 4 });
    expect(parseAnnualPct(' 4.15% ')).toEqual({ ok: true, pct: 4.15 });
    expect(parseAnnualPct('20')).toEqual({ ok: true, pct: 20 });
  });
  it.each(['0', '0.00', '20.01', '-3', '4,1', '4.123', 'abc', '%'])('rejects %s', (input) => {
    expect(parseAnnualPct(input).ok).toBe(false);
  });
});

describe('estimateStatus', () => {
  const opening = tx('opening', 10_000_000, '2026-01-01');

  it('waits until 30 days have passed', () => {
    expect(estimateStatus({ pct: 4, from: '2026-01-01', transactions: [opening], today: '2026-01-30' })).toEqual({
      state: 'waiting',
      nextOn: '2026-01-31',
    });
  });

  it('is due on day 30 and compounds by days', () => {
    const s = estimateStatus({ pct: 4, from: '2026-01-01', transactions: [opening], today: '2026-01-31' });
    // 10,000,000 * 1.04^(30/365) = 10,032,288.2
    expect(s).toEqual({
      state: 'due',
      anchor: '2026-01-01',
      balanceAgorot: 10_000_000,
      newValueAgorot: 10_032_288,
      deltaAgorot: 32_288,
    });
  });

  it('gives exactly the yearly rate after 365 days', () => {
    expect(
      estimateStatus({ pct: 4, from: '2026-01-01', transactions: [opening], today: '2027-01-01' }),
    ).toMatchObject({ deltaAgorot: 400_000 });
  });

  it('counts from the last revaluation, so a manual correction is never counted twice', () => {
    const transactions = [opening, tx('gain', 50_000, '2026-02-20')];
    expect(estimateStatus({ pct: 4, from: '2026-01-01', transactions, today: '2026-03-01' })).toEqual({
      state: 'waiting',
      nextOn: '2026-03-22',
    });
    expect(estimateStatus({ pct: 4, from: '2026-01-01', transactions, today: '2026-03-22' })).toMatchObject({
      state: 'due',
      anchor: '2026-02-20',
      balanceAgorot: 10_050_000,
    });
  });

  it('ignores revaluations from before the estimate was turned on', () => {
    const transactions = [opening, tx('loss', 1000, '2026-02-01')];
    expect(estimateStatus({ pct: 4, from: '2026-06-01', transactions, today: '2026-07-01' })).toMatchObject({
      anchor: '2026-06-01',
    });
  });

  it('a deposit earns only from its own date, whatever the list order', () => {
    const deposit = tx('deposit', 10_000_000, '2026-12-31');
    const a = estimateStatus({ pct: 4, from: '2026-01-01', transactions: [deposit, opening], today: '2027-01-01' });
    // a year on the opening (400,000) plus one day on the deposit and the accrued sum
    expect(a).toMatchObject({ balanceAgorot: 20_000_000, deltaAgorot: 401_075 });
  });

  it('a withdrawal stops earning from its date', () => {
    const transactions = [opening, tx('withdrawal', 5_000_000, '2026-01-31')];
    expect(estimateStatus({ pct: 4, from: '2026-01-01', transactions, today: '2026-01-31' })).toMatchObject({
      balanceAgorot: 5_000_000,
      deltaAgorot: 32_288,
    });
  });

  it('is idle when there is nothing to earn on, including after withdrawing everything', () => {
    const emptied = [opening, tx('withdrawal', 10_000_000, '2026-02-15')];
    expect(estimateStatus({ pct: 4, from: '2026-01-01', transactions: emptied, today: '2026-05-01' })).toEqual({
      state: 'idle',
    });
    expect(
      estimateStatus({ pct: 4, from: '2026-01-01', transactions: [tx('opening', 0, '2026-01-01')], today: '2026-05-01' }),
    ).toEqual({ state: 'idle' });
  });

  it('growth from before the fund was emptied does not come back with a new deposit', () => {
    const transactions = [
      opening,
      tx('withdrawal', 10_000_000, '2026-06-01'),
      tx('deposit', 100_000, '2026-12-01'),
    ];
    // 100,000 * (1.04^(31/365) - 1) = 333.7
    expect(estimateStatus({ pct: 4, from: '2026-01-01', transactions, today: '2027-01-01' })).toMatchObject({
      balanceAgorot: 100_000,
      deltaAgorot: 334,
    });
  });

  it('moving everything out and back in on the same day keeps the growth', () => {
    const transactions = [
      opening,
      tx('withdrawal', 10_000_000, '2026-01-31'),
      tx('deposit', 10_000_000, '2026-01-31'),
    ];
    expect(estimateStatus({ pct: 4, from: '2026-01-01', transactions, today: '2026-01-31' })).toMatchObject({
      deltaAgorot: 32_288,
    });
  });

  it('counts calendar days correctly across the daylight-saving change', () => {
    expect(
      estimateStatus({ pct: 4, from: '2026-03-10', transactions: [opening], today: '2026-03-20' }),
    ).toEqual({ state: 'waiting', nextOn: '2026-04-09' });
  });
});

describe('estimateFieldsToSave', () => {
  const today = '2026-12-10';
  const on = { pct: 4, from: '2026-11-01' };
  it('sends nothing when unchanged', () => {
    expect(estimateFieldsToSave(on, 4, true, today)).toEqual({});
    expect(estimateFieldsToSave(null, null, true, today)).toEqual({});
    expect(estimateFieldsToSave(null, 4, false, today)).toEqual({});
  });
  it('starts counting today when turned on', () => {
    expect(estimateFieldsToSave(null, 4, true, today)).toEqual({ est_annual_pct: 4, est_from: today });
  });
  it('keeps the start date when only the rate changes', () => {
    // Both columns are sent, so the pair is valid even if the partner turned it off meanwhile.
    expect(estimateFieldsToSave(on, 3.5, true, today)).toEqual({ est_annual_pct: 3.5, est_from: '2026-11-01' });
  });
  it('turns off when cleared or when the type changes', () => {
    const off = { est_annual_pct: null, est_from: null };
    expect(estimateFieldsToSave(on, null, true, today)).toEqual(off);
    expect(estimateFieldsToSave(on, 4, false, today)).toEqual(off);
  });
});
