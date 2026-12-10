import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

const KEY = 'savings.collapsed-lists';

/** Which lists are folded on this device ('none' = the unlisted group). */
export function useCollapsedLists(): [ReadonlySet<string>, (id: string) => void] {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        const ids: unknown = raw ? JSON.parse(raw) : [];
        if (active && Array.isArray(ids)) setCollapsed(new Set(ids.filter((x) => typeof x === 'string')));
      })
      .catch(() => {}); // only a display preference
    return () => {
      active = false;
    };
  }, []);

  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      AsyncStorage.setItem(KEY, JSON.stringify([...next])).catch(() => {});
      return next;
    });
  return [collapsed, toggle];
}
