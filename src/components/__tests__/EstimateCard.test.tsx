import { fireEvent, render, screen } from '@testing-library/react-native';

import { todayLocalISO } from '@/lib/dates';
import { addDaysISO } from '@/lib/estimate';

import { EstimateCard } from '../EstimateCard';

const mockMutate = jest.fn();
const mockConfirm = jest.fn();
jest.mock('@/data/savings', () => ({
  useApplyEstimate: () => ({ mutate: mockMutate, isPending: false, error: null }),
  useConfirmBalance: () => ({ mutate: mockConfirm, isPending: false, error: null }),
}));

const today = todayLocalISO();
const saving = (over: object) =>
  ({
    id: 's1',
    location_type: 'money_market_fund',
    balance_agorot: 10_000_000,
    est_annual_pct: 4,
    est_from: addDaysISO(today, -30),
    ...over,
  }) as never;
const transactions = [
  { kind: 'opening', amount_agorot: 10_000_000, occurred_on: addDaysISO(today, -60) },
] as never;

beforeEach(() => mockMutate.mockClear());

describe('EstimateCard', () => {
  it('applies the suggestion with the state it was computed from', async () => {
    await render(<EstimateCard saving={saving({})} transactions={transactions} onEnterExact={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'אישור ההערכה' }));
    expect(mockMutate).toHaveBeenCalledWith({
      savingId: 's1',
      from: addDaysISO(today, -30),
      balanceAgorot: 10_000_000,
      amountAgorot: 32_288,
      on: today,
      note: 'הערכה לפי 4% בשנה',
    });
  });

  it('offers to enter the exact amount instead', async () => {
    const onEnterExact = jest.fn();
    await render(<EstimateCard saving={saving({})} transactions={transactions} onEnterExact={onEnterExact} />);
    await fireEvent.press(screen.getByRole('button', { name: 'הזנת סכום מדויק' }));
    expect(onEnterExact).toHaveBeenCalled();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('can mark the current balance as already right, recording nothing', async () => {
    await render(<EstimateCard saving={saving({})} transactions={transactions} onEnterExact={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'היתרה כבר מעודכנת' }));
    expect(mockConfirm).toHaveBeenCalledWith({ savingId: 's1', on: today });
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('shows only a status line before a month has passed', async () => {
    await render(
      <EstimateCard saving={saving({ est_from: today })} transactions={transactions} onEnterExact={jest.fn()} />,
    );
    expect(screen.getByText(/ההצעה הבאה/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['the estimate is off', { est_annual_pct: null, est_from: null }],
    ['the type is not a money market fund', { location_type: 'bank_account' }],
    ['the history and balance are out of step (mid-refresh)', { balance_agorot: 1 }],
  ])('shows nothing when %s', async (_name, over) => {
    await render(<EstimateCard saving={saving(over)} transactions={transactions} onEnterExact={jest.fn()} />);
    expect(screen.queryByText(/הערכה/)).toBeNull();
  });
});
