import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { todayLocalISO } from '@/lib/dates';

/** Local today (YYYY-MM-DD), refreshed when the app returns to the foreground on a later day. */
export function useToday(): string {
  const [today, setToday] = useState(() => todayLocalISO());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(todayLocalISO());
    });
    return () => sub.remove();
  }, []);
  return today;
}
