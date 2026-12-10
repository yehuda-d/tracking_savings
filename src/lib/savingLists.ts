import { locationLabel } from './locationTypes';
import type { LocationType, SavingList, SavingWithBalance } from './types';

interface Ordered {
  id: string;
  sort_index?: number | null;
  created_at: string;
}

/** Manual order first, then items never placed by creation time. Must match the SQL functions. */
export function inOrder<T extends Ordered>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) =>
      (a.sort_index ?? Infinity) - (b.sort_index ?? Infinity) ||
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id),
  );
}

export type HomeRow =
  | {
      type: 'header';
      key: string;
      /** null = the "no list" group. */
      list: SavingList | null;
      count: number;
      totalAgorot: number;
      collapsed: boolean;
    }
  | { type: 'saving'; key: string; saving: SavingWithBalance }
  | { type: 'add'; key: string; listId: string };

/** The home screen as one flat column: each list's title, savings and "add" row, then unlisted savings. */
export function buildRows(
  savings: readonly SavingWithBalance[],
  lists: readonly SavingList[],
  collapsedIds: ReadonlySet<string>,
): HomeRow[] {
  const known = new Set(lists.map((l) => l.id));
  const groupOf = (s: SavingWithBalance) => (s.list_id && known.has(s.list_id) ? s.list_id : null);
  const groups: (SavingList | null)[] = [...inOrder(lists), null];

  return groups.flatMap((list): HomeRow[] => {
    const id = list?.id ?? null;
    const members = inOrder(savings.filter((s) => groupOf(s) === id));
    const rows = members.map((saving): HomeRow => ({ type: 'saving', key: saving.id, saving }));
    if (lists.length === 0) return rows;
    const groupKey = id ?? 'none';
    const collapsed = collapsedIds.has(groupKey);
    const header: HomeRow = {
      type: 'header',
      key: `header:${groupKey}`,
      list,
      count: members.length,
      totalAgorot: members.reduce((sum, s) => sum + s.balance_agorot, 0),
      collapsed,
    };
    if (collapsed) return [header];
    return id ? [header, ...rows, { type: 'add', key: `add:${id}`, listId: id }] : [header, ...rows];
  });
}

export interface DropTarget {
  /** Where the insertion line is drawn: before this row index. */
  slot: number;
  listId: string | null;
  /** The saving it lands before; null = end of the list. */
  beforeId: string | null;
}

/** Turns "dropped before row `slot`" into a list and position. `rows` excludes the dragged row. */
export function dropTarget(rows: readonly HomeRow[], slot: number): DropTarget {
  let at = slot;
  if (at === 0 && rows[0]?.type === 'header') at = 1;
  if (rows[at - 1]?.type === 'add') at -= 1;
  let listId: string | null = null;
  for (let i = at - 1; i >= 0; i--) {
    const r = rows[i];
    if (r.type === 'header') {
      listId = r.list?.id ?? null;
      break;
    }
  }
  const next = rows[at];
  return { slot: at, listId, beforeId: next?.type === 'saving' ? next.saving.id : null };
}

/** Local version of the place_saving SQL function, for showing the result immediately. */
export function placeSaving(
  savings: readonly SavingWithBalance[],
  savingId: string,
  listId: string | null,
  beforeId: string | null,
): SavingWithBalance[] {
  const order = inOrder(savings.filter((s) => (s.list_id ?? null) === listId && s.id !== savingId)).map((s) => s.id);
  const at = beforeId === null ? -1 : order.indexOf(beforeId);
  order.splice(at === -1 ? order.length : at, 0, savingId);
  const index = new Map(order.map((id, i) => [id, i + 1]));
  return savings.map((s) => {
    const sort_index = index.get(s.id);
    return sort_index === undefined ? s : { ...s, list_id: listId, sort_index };
  });
}

const normalize = (text: string) => text.toLowerCase().replace(/["'׳״`]/g, '');

/** Every typed word must appear in the name, type, institution, linked fund (name or number) or note. */
export function filterSavings(
  savings: readonly SavingWithBalance[],
  query: string,
  type: LocationType | null,
): SavingWithBalance[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return savings.filter((s) => {
    if (type && s.location_type !== type) return false;
    const text = normalize(
      [s.purpose, locationLabel(s.location_type), s.institution, s.fund_name, s.fund_id, s.notes]
        .filter((x) => x != null)
        .join(' '),
    );
    return words.every((w) => text.includes(w));
  });
}
