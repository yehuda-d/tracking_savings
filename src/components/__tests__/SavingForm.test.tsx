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

describe('SavingForm list', () => {
  const lists = [
    { id: 'L1', name: 'ילדים', sort_index: 1, created_at: '' },
    { id: 'L2', name: 'דירה', sort_index: 2, created_at: '' },
  ] as never;
  const renderWith = async (over: object, extra: object = {}) => {
    const onSubmit = jest.fn();
    await render(
      <SavingForm
        mode="edit"
        initial={{ ...initial, ...over } as never}
        lists={lists}
        submitting={false}
        onSubmit={onSubmit}
        {...extra}
      />,
    );
    return onSubmit;
  };

  it('moves to another list, or out of one', async () => {
    const onSubmit = await renderWith({ list_id: 'L1' });
    await fireEvent.press(screen.getByRole('radio', { name: 'דירה' }));
    await save();
    expect(onSubmit.mock.calls[0][0].list_id).toBe('L2');
    await fireEvent.press(screen.getByRole('radio', { name: 'בלי רשימה' }));
    await save();
    expect(onSubmit.mock.calls[1][0].list_id).toBeNull();
  });

  it('does not touch the list when it was not changed', async () => {
    const onSubmit = await renderWith({ list_id: 'L1' });
    await save();
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('list_id');
  });

  it('starts in the list it was opened from', async () => {
    const onSubmit = jest.fn();
    await render(<SavingForm mode="create" lists={lists} initialListId="L2" submitting={false} onSubmit={onSubmit} />);
    expect(screen.getByRole('radio', { name: 'דירה' }).props.accessibilityState).toMatchObject({ selected: true });
  });
});

describe('SavingForm estimate', () => {
  it('turns the estimate on from today', async () => {
    const onSubmit = await renderForm();
    await fireEvent.changeText(screen.getByLabelText(FIELD), '4.1');
    await save();
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ est_annual_pct: 4.1, est_from: todayLocalISO() });
  });

  it("an unrelated edit leaves the partner's change alone", async () => {
    const onSubmit = jest.fn();
    const form = (over: object) => (
      <SavingForm mode="edit" initial={{ ...initial, ...over } as never} submitting={false} onSubmit={onSubmit} />
    );
    const view = await render(form({}));
    await view.rerender(form({ est_annual_pct: 4, est_from: '2026-12-01', fund_id: 880 }));
    await fireEvent.changeText(screen.getByLabelText('הערה (לא חובה)'), 'חדש');
    await save();
    const sent = onSubmit.mock.calls[0][0];
    expect(sent.notes).toBe('חדש');
    expect(sent).not.toHaveProperty('est_annual_pct');
    expect(sent).not.toHaveProperty('est_from');
    expect(sent).not.toHaveProperty('fund_id');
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
