import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { usePlaceSaving } from '../lists';
import { queryKeys } from '../queryKeys';

const mockRpc = jest.fn();
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mockRpc(...args) } }));

const saving = (id: string, sort_index: number) =>
  ({ id, list_id: null, sort_index, created_at: '2026-01-01T00:00:00Z', balance_agorot: 1 }) as never;

async function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, queryFn: () => Promise.reject(new Error('offline')) } } });
  client.setQueryData(queryKeys.savings, [saving('a', 1), saving('b', 2)]);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = await renderHook(() => usePlaceSaving(), { wrapper });
  const order = () =>
    (client.getQueryData(queryKeys.savings) as { id: string; sort_index: number }[])
      .slice()
      .sort((x, y) => x.sort_index - y.sort_index)
      .map((x) => x.id);
  return { hook, order };
}

describe('usePlaceSaving', () => {
  it('shows the move at once and keeps it when saved', async () => {
    mockRpc.mockResolvedValue({ error: null });
    const { hook, order } = await setup();
    await act(async () => {
      hook.result.current.mutate({ savingId: 'b', listId: null, beforeId: 'a' });
    });
    expect(order()).toEqual(['b', 'a']);
  });

  it('puts the saving back when saving fails, even with no connection for the refetch', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'Failed to fetch' } });
    const { hook, order } = await setup();
    await act(async () => {
      await hook.result.current.mutateAsync({ savingId: 'b', listId: null, beforeId: 'a' }).catch(() => {});
    });
    expect(order()).toEqual(['a', 'b']);
  });
});
