import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { placeSaving } from '@/lib/savingLists';
import { supabase } from '@/lib/supabase';
import type { SavingList, SavingWithBalance } from '@/lib/types';

import { queryKeys } from './queryKeys';

export function useLists() {
  return useQuery({
    queryKey: queryKeys.lists,
    queryFn: async (): Promise<SavingList[]> => {
      const { data, error } = await supabase.from('saving_lists').select('id, household_id, name, sort_index, created_at');
      if (error) throw error;
      return (data ?? []) as SavingList[];
    },
  });
}

export function useCreateList() {
  const queryClient = useQueryClient();
  return useMutation({
    // household_id and created_by are filled in by the database.
    mutationFn: async (name: string): Promise<void> => {
      const { error } = await supabase.from('saving_lists').insert({ name: name.trim() });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.lists }),
  });
}

export function useRenameList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }): Promise<void> => {
      const { data, error } = await supabase
        .from('saving_lists')
        .update({ name: name.trim() })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('LIST_NOT_FOUND');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.lists }),
  });
}

/** Deletes only the list; its savings stay and become unlisted. */
export function useDeleteList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const { error } = await supabase.from('saving_lists').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_void, id) => {
      queryClient.setQueryData<SavingList[]>(queryKeys.lists, (old) => old?.filter((l) => l.id !== id));
      queryClient.invalidateQueries({ queryKey: queryKeys.lists });
      queryClient.invalidateQueries({ queryKey: queryKeys.savings });
      queryClient.invalidateQueries({ queryKey: ['saving'] });
    },
  });
}

export function useMoveList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, up }: { id: string; up: boolean }): Promise<void> => {
      const { error } = await supabase.rpc('move_list', { p_list_id: id, p_up: up });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.lists }),
  });
}

export interface PlaceSavingInput {
  savingId: string;
  listId: string | null;
  beforeId: string | null;
}

const PLACE_KEY = ['place-saving'] as const;

/** Moves a saving; the new order shows at once and the server's version replaces it when done. */
export function usePlaceSaving() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: PLACE_KEY,
    // One at a time, so quick successive moves reach the server in order.
    scope: { id: 'place-saving' },
    mutationFn: async (i: PlaceSavingInput): Promise<void> => {
      const { error } = await supabase.rpc('place_saving', {
        p_saving_id: i.savingId,
        p_list_id: i.listId,
        p_before_id: i.beforeId,
      });
      if (error) throw error;
    },
    onMutate: (i) => {
      // Synchronous, so the dropped card never shows in its old place for a frame.
      const previous = queryClient.getQueryData<SavingWithBalance[]>(queryKeys.savings);
      const listIds = queryClient.getQueryData<SavingList[]>(queryKeys.lists)?.map((l) => l.id);
      void queryClient.cancelQueries({ queryKey: queryKeys.savings });
      if (previous) {
        queryClient.setQueryData(queryKeys.savings, placeSaving(previous, i.savingId, i.listId, i.beforeId, listIds));
      }
      return { previous };
    },
    // Put it back even when the refetch below fails too (no connection).
    onError: (_e, _i, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKeys.savings, ctx.previous);
    },
    onSettled: (_r, error, i) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.saving(i.savingId) });
      // While another move is waiting, a refetch would briefly show the order without it.
      // On failure the refetch is what puts the saving back.
      if (error || queryClient.isMutating({ mutationKey: PLACE_KEY }) === 1) {
        queryClient.invalidateQueries({ queryKey: queryKeys.savings });
      }
    },
  });
}
