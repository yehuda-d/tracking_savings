import { buildRows, dropTarget, filterSavings, inOrder, neighbourTarget, placeSaving } from '../savingLists';
import type { SavingList, SavingWithBalance } from '../types';

const s = (id: string, over: Partial<SavingWithBalance> = {}) =>
  ({
    id,
    purpose: id,
    institution: 'לאומי',
    location_type: 'bank_account',
    notes: null,
    list_id: null,
    sort_index: null,
    created_at: `2026-01-01T00:00:0${id.length}Z`,
    balance_agorot: 100,
    ...over,
  }) as SavingWithBalance;
const l = (id: string, sort_index: number | null = null) =>
  ({ id, name: id, sort_index, created_at: '2026-01-01T00:00:00Z' }) as SavingList;
const none = new Set<string>();
const keys = (rows: { key: string }[]) => rows.map((r) => r.key);

describe('inOrder', () => {
  it('compares timestamps like the database, also with and without fractions of a second', () => {
    const items = [s('b', { created_at: '2026-01-01T10:00:00.5+00:00' }), s('a', { created_at: '2026-01-01T10:00:00+00:00' })];
    expect(inOrder(items).map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('sorts by index, then unplaced ones by creation', () => {
    const items = [s('new', { created_at: '2026-03-01' }), s('old', { created_at: '2026-02-01' }), s('b', { sort_index: 2 }), s('a', { sort_index: 1 })];
    expect(inOrder(items).map((x) => x.id)).toEqual(['a', 'b', 'old', 'new']);
  });
});

describe('buildRows', () => {
  it('is a plain list of savings when there are no lists', () => {
    expect(keys(buildRows([s('a'), s('b')], [], none))).toEqual(['a', 'b']);
  });

  it('groups by list, with the unlisted group last and totals per group', () => {
    const rows = buildRows([s('a'), s('b', { list_id: 'L2' }), s('c', { list_id: 'L2' })], [l('L2', 2), l('L1', 1)], none);
    expect(keys(rows)).toEqual(['header:L1', 'add:L1', 'header:L2', 'b', 'c', 'add:L2', 'header:none', 'a']);
    expect(rows[2]).toMatchObject({ type: 'header', count: 2, totalAgorot: 200, collapsed: false });
  });

  it('hides the content of a collapsed list but keeps its total', () => {
    const rows = buildRows([s('b', { list_id: 'L1' })], [l('L1')], new Set(['L1']));
    expect(keys(rows)).toEqual(['header:L1', 'header:none']);
    expect(rows[0]).toMatchObject({ totalAgorot: 100, collapsed: true });
  });

  it('shows a saving whose list is not loaded (just deleted) as unlisted', () => {
    expect(keys(buildRows([s('a', { list_id: 'gone' })], [l('L1')], none))).toContain('a');
    expect(keys(buildRows([s('a', { list_id: 'gone' })], [], none))).toEqual(['a']);
  });
});

describe('dropTarget (rows without the dragged one)', () => {
  const rows = buildRows(
    [s('a', { list_id: 'L1', sort_index: 1 }), s('b', { list_id: 'L1', sort_index: 2 }), s('x')],
    [l('L1', 1), l('L2', 2)],
    new Set(['L2']),
  );
  // 0 header:L1, 1 a, 2 b, 3 add:L1, 4 header:L2 (collapsed), 5 header:none, 6 x
  it.each([
    [0, { slot: 1, listId: 'L1', beforeId: 'a' }], // above the first title
    [1, { slot: 1, listId: 'L1', beforeId: 'a' }],
    [2, { slot: 2, listId: 'L1', beforeId: 'b' }],
    [3, { slot: 3, listId: 'L1', beforeId: null }],
    [4, { slot: 3, listId: 'L1', beforeId: null }], // below the "add" row is still the end of L1
    [5, { slot: 5, listId: 'L2', beforeId: null }], // onto a collapsed list
    [6, { slot: 6, listId: null, beforeId: 'x' }],
    [7, { slot: 7, listId: null, beforeId: null }],
  ])('slot %i', (slot, expected) => {
    expect(dropTarget(rows, slot)).toEqual(expected);
  });
  it('works without lists', () => {
    const flat = buildRows([s('a'), s('b')], [], none);
    expect(dropTarget(flat, 0)).toEqual({ slot: 0, listId: null, beforeId: 'a' });
    expect(dropTarget(flat, 2)).toEqual({ slot: 2, listId: null, beforeId: null });
  });
});

describe('placeSaving', () => {
  const all = [s('a'), s('bb'), s('ccc'), s('z', { list_id: 'L1' })];
  const order = (items: SavingWithBalance[], list: string | null) =>
    inOrder(items.filter((x) => x.list_id === list)).map((x) => x.id);

  it('moves within a list', () => {
    expect(order(placeSaving(all, 'ccc', null, 'a'), null)).toEqual(['ccc', 'a', 'bb']);
    expect(order(placeSaving(all, 'a', null, null), null)).toEqual(['bb', 'ccc', 'a']);
  });
  it('moves between lists', () => {
    const next = placeSaving(all, 'bb', 'L1', 'z');
    expect(order(next, 'L1')).toEqual(['bb', 'z']);
    expect(order(next, null)).toEqual(['a', 'ccc']);
  });
  it('treats a saving of a just-deleted list as unlisted, like the screen does', () => {
    const items = [s('a'), s('gone', { list_id: 'deleted' })];
    expect(order(placeSaving(items, 'a', null, null, ['L1']), null)).toEqual(['gone', 'a']);
  });

  it('goes to the end when the neighbour is gone, and does not change the input', () => {
    expect(order(placeSaving(all, 'a', 'L1', 'missing'), 'L1')).toEqual(['z', 'a']);
    expect(all[0].list_id).toBeNull();
  });
});

describe('filterSavings', () => {
  const items = [
    s('דירה', { institution: 'מגדל כספית', location_type: 'money_market_fund', notes: 'מספר 5112345' }),
    s('ילדים', { institution: 'מיטב', location_type: 'study_fund', fund_id: 880, fund_name: 'מיטב השתלמות כללי' }),
    s('חופשה', { institution: 'בנק הפועלים בע"מ' }),
  ];
  const find = (query: string, type: SavingWithBalance['location_type'] | null = null) =>
    filterSavings(items, query, type).map((x) => x.id);

  it.each([
    ['name', 'דיר', ['דירה']],
    ['institution', 'מגדל', ['דירה']],
    ['linked fund name', 'כללי', ['ילדים']],
    ['fund number', '880', ['ילדים']],
    ['number in the note', '5112345', ['דירה']],
    ['type name', 'קרן השתלמות', ['ילדים']],
    ['several words across fields', 'ילדים מיטב', ['ילדים']],
    ['quotes typed differently', 'בע״מ', ['חופשה']],
    ['nothing', 'xyz', []],
    ['final letters typed as regular ones', 'דירה מגדל כספית', ['דירה']],
    ['a hyphen instead of a space', 'קרן-השתלמות', ['ילדים']],
    ['a maqaf instead of a space', 'קרן־השתלמות', ['ילדים']],
  ])('by %s', (_name, query, expected) => expect(find(query)).toEqual(expected));

  it('by type, alone or with text', () => {
    expect(find('', 'study_fund')).toEqual(['ילדים']);
    expect(find('דירה', 'study_fund')).toEqual([]);
    expect(find('  ')).toHaveLength(3);
  });
});

describe('neighbourTarget (move up / down without dragging)', () => {
  const rows = buildRows(
    [s('a', { list_id: 'L1', sort_index: 1 }), s('b', { list_id: 'L1', sort_index: 2 }), s('x')],
    [l('L1', 1), l('L2', 2)],
    none,
  );
  it('moves within a list', () => {
    expect(neighbourTarget(rows, 'b', 'up')).toMatchObject({ listId: 'L1', beforeId: 'a' });
    expect(neighbourTarget(rows, 'a', 'down')).toMatchObject({ listId: 'L1', beforeId: null });
  });
  it('crosses into the next or previous group', () => {
    expect(neighbourTarget(rows, 'b', 'down')).toMatchObject({ listId: 'L2', beforeId: null });
    expect(neighbourTarget(rows, 'x', 'up')).toMatchObject({ listId: 'L2', beforeId: null });
  });
  it('returns null at the very top or bottom', () => {
    expect(neighbourTarget(rows, 'a', 'up')).toBeNull();
    expect(neighbourTarget(rows, 'x', 'down')).toBeNull();
  });
  it('works without lists', () => {
    const flat = buildRows([s('a'), s('b')], [], none);
    expect(neighbourTarget(flat, 'b', 'up')).toMatchObject({ listId: null, beforeId: 'a' });
    expect(neighbourTarget(flat, 'b', 'down')).toBeNull();
  });
});

describe('search order', () => {
  it('follows the screen: list by list', () => {
    const rows = buildRows(
      [s('a', { list_id: 'L2', sort_index: 1 }), s('b', { list_id: 'L1', sort_index: 2 }), s('c', { list_id: 'L1', sort_index: 1 })],
      [l('L1', 1), l('L2', 2)],
      new Set(['L1']),
      { ignoreCollapsed: true },
    );
    expect(rows.filter((r) => r.type === 'saving').map((r) => r.key)).toEqual(['c', 'b', 'a']);
  });
});
