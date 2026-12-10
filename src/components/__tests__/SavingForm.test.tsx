import { fireEvent, render, screen } from '@testing-library/react-native';

import { todayLocalISO } from '@/lib/dates';

import { SavingForm } from '../SavingForm';

jest.mock('../FundPicker', () => ({ FundPicker: () => null }));

const FIELD = 'תשואה שנתית משוערת (%)';
const initial = {
  id: 's1',
  purpose: 'חירום',
  location_type: 'money_market_fund',
  institution: 'מגדל',
  notes: null,
  goal_agorot: null,
  goal_date: null,
  est_annual_pct: null,
  est_from: null,
};

async function renderForm(over: object = {}) {
  const onSubmit = jest.fn();
  await render(
    <SavingForm mode="edit" initial={{ ...initial, ...over } as never} submitting={false} onSubmit={onSubmit} />,
  );
  return onSubmit;
}
const save = () => fireEvent.press(screen.getByRole('button', { name: 'שמירת שינויים' }));

describe('SavingForm estimate', () => {
  it('turns the estimate on from today', async () => {
    const onSubmit = await renderForm();
    await fireEvent.changeText(screen.getByLabelText(FIELD), '4.1');
    await save();
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ est_annual_pct: 4.1, est_from: todayLocalISO() });
  });

  it('does not submit an invalid rate', async () => {
    const onSubmit = await renderForm();
    await fireEvent.changeText(screen.getByLabelText(FIELD), '400');
    await save();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/אחוז/)).toBeTruthy();
  });

  it('turns it off, and ignores a hidden invalid rate, when the type changes', async () => {
    const onSubmit = await renderForm({ est_annual_pct: 4, est_from: '2026-01-01' });
    await fireEvent.changeText(screen.getByLabelText(FIELD), '400');
    await fireEvent.press(screen.getByText('חשבון בנק'));
    expect(screen.queryByLabelText(FIELD)).toBeNull();
    await save();
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ est_annual_pct: null, est_from: null });
  });
});
