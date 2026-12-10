import { locationLabel } from './locationTypes';
import type { LocationType, SavingList, SavingWithBalance } from './types';

interface Ordered {
  id: string;
  sort_index?: number | null;
  created_at: string;
}

/** Manual order first, then items never placed by creation time. Must match the SQL functions. */
export function inOrder<T extends Ordered>(items: readonly T[]): T[] {
  // Real time values, not text: "10:00:00+00" and "10:00:00.5+00" sort differently as strings.
  const time = (x: Ordered) => Date.parse(x.created_at) || 0;
  const byId = (a: Ordered, b: Ordered) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return [...items].sort(
    (a, b) => (a.sort_index ?? Infinity) - (b.sort_index ?? Infinity) || time(a) - time(b) || byId(a, b),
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
  { ignoreCollapsed = false }: { ignoreCollapsed?: boolean } = {},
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
    const collapsed = !ignoreCollapsed && collapsedIds.has(groupKey);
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

/** Where moving a saving one step up or down would put it, crossing into neighbouring lists; null at either end. */
export function neighbourTarget(rows: readonly HomeRow[], key: string, direction: 'up' | 'down'): DropTarget | null {
  const from = rows.findIndex((r) => r.key === key);
  if (from === -1) return null;
  const rest = rows.filter((r) => r.key !== key);
  const here = dropTarget(rest, from);
  const step = direction === 'up' ? -1 : 1;
  for (let slot = from + step; slot >= 0 && slot <= rest.length; slot += step) {
    const t = dropTarget(rest, slot);
    if (t.listId !== here.listId || t.beforeId !== here.beforeId) return t;
  }
  return null;
}

/**
 * Local version of the place_saving SQL function, for showing the result immediately.
 * `knownListIds`: a saving whose list isn't among them (just deleted) counts as unlisted, as on screen.
 */
export function placeSaving(
  savings: readonly SavingWithBalance[],
  savingId: string,
  listId: string | null,
  beforeId: string | null,
  knownListIds?: readonly string[],
): SavingWithBalance[] {
  const known = knownListIds && new Set(knownListIds);
  const groupOf = (s: SavingWithBalance) => (s.list_id && (!known || known.has(s.list_id)) ? s.list_id : null);
  const order = inOrder(savings.filter((s) => groupOf(s) === listId && s.id !== savingId)).map((s) => s.id);
  const at = beforeId === null ? -1 : order.indexOf(beforeId);
  order.splice(at === -1 ? order.length : at, 0, savingId);
  const index = new Map(order.map((id, i) => [id, i + 1]));
  return savings.map((s) => {
    const sort_index = index.get(s.id);
    return sort_index === undefined ? s : { ...s, list_id: listId, sort_index };
  });
}

const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

/** Lenient text for search: no quotes or niqqud, final letters as regular ones, hyphens as spaces. */
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[-־–]/g, ' ')
    .replace(/[\u0591-\u05C7"'׳״`]/g, '')
    .replace(/[ךםןףץ]/g, (c) => FINALS[c]);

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
