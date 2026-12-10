import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { todayLocalISO } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import type { SavingInput, SavingWithBalance } from '@/lib/types';

import { queryKeys } from './queryKeys';

export function useSavings() {
  return useQuery({
    queryKey: queryKeys.savings,
    queryFn: async (): Promise<SavingWithBalance[]> => {
      const { data, error } = await supabase
        .from('savings_with_balance')
        .select('*')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as SavingWithBalance[];
    },
  });
}

export function useSaving(id: string) {
  return useQuery({
    queryKey: queryKeys.saving(id),
    queryFn: async (): Promise<SavingWithBalance | null> => {
      const { data, error } = await supabase.from('savings_with_balance').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return (data as SavingWithBalance | null) ?? null;
    },
    enabled: Boolean(id),
  });
}

export function useCreateSaving() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SavingInput & { openingAgorot: number }): Promise<string> => {
      const { data, error } = await supabase.rpc('create_saving', {
        p_purpose: input.purpose,
        p_location_type: input.location_type,
        p_institution: input.institution,
        p_notes: input.notes,
        p_opening_agorot: input.openingAgorot,
        p_goal_agorot: input.goal_agorot,
        p_goal_date: input.goal_date,
        p_opened_on: todayLocalISO(),
      });
      if (error) throw error;
      const id = data as string;
      const extras = {
        ...(input.fund_id
          ? { fund_id: input.fund_id, fund_name: input.fund_name, fund_synced_through: input.fund_synced_through }
          : {}),
        ...(input.est_annual_pct ? { est_annual_pct: input.est_annual_pct, est_from: input.est_from } : {}),
      };
      if (Object.keys(extras).length > 0) {
        // Best effort: the saving already exists, so a failure here must not make the user
        // retry (that would create a duplicate). They can set it again from the edit screen.
        await supabase.from('savings').update(extras).eq('id', id);
      }
      // Separate, so a list the partner just deleted doesn't also lose the fields above.
      if (input.list_id) await supabase.from('savings').update({ list_id: input.list_id }).eq('id', id);
      return id;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.savings }),
  });
}

export function useUpdateSaving() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: { id: string } & SavingInput): Promise<void> => {
      const { data, error } = await supabase
        .from('savings')
        .update({
          purpose: input.purpose,
          location_type: input.location_type,
          institution: input.institution,
          notes: input.notes,
          goal_agorot: input.goal_agorot,
          goal_date: input.goal_date,
          ...(input.fund_id !== undefined
            ? { fund_id: input.fund_id, fund_name: input.fund_name, fund_synced_through: input.fund_synced_through }
            : {}),
          ...(input.est_annual_pct !== undefined ? { est_annual_pct: input.est_annual_pct } : {}),
          ...(input.est_from !== undefined ? { est_from: input.est_from } : {}),
          ...(input.list_id !== undefined ? { list_id: input.list_id } : {}),
        })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('NOT_FOUND');
    },
    onSuccess: (_void, { id }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.savings });
      queryClient.invalidateQueries({ queryKey: queryKeys.saving(id) });
    },
  });
}

export function useDeleteSaving() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      const { error } = await supabase.from('savings').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_void, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.saving(id) });
      queryClient.removeQueries({ queryKey: queryKeys.transactions(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.savings });
    },
  });
}

export interface ApplyFundYieldInput {
  savingId: string;
  /** YYYYMM of the latest month being applied. */
  through: number;
  kind: 'gain' | 'loss' | null;
  amountAgorot: number;
  note: string | null;
}

/** Records an official fund return (or just marks it as handled) atomically on the server. */
export function useApplyFundYield() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (i: ApplyFundYieldInput): Promise<void> => {
      const { error } = await supabase.rpc('apply_fund_yield', {
        p_saving_id: i.savingId,
        p_through: i.through,
        p_kind: i.kind,
        p_amount: i.kind ? i.amountAgorot : 0,
        p_note: i.note,
      });
      if (error) throw error;
    },
    onSettled: (_r, _e, i) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.saving(i.savingId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions(i.savingId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.savings });
    },
  });
}

export interface ApplyEstimateInput {
  savingId: string;
  /** What the suggestion was computed from; the server refuses if either changed. */
  from: string;
  balanceAgorot: number;
  amountAgorot: number;
  /** Local today, YYYY-MM-DD. */
  on: string;
  note: string;
}

/** Records an estimated gain, unless the saving changed since the suggestion was shown. */
export function useApplyEstimate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (i: ApplyEstimateInput): Promise<void> => {
      const { error } = await supabase.rpc('apply_estimate', {
        p_saving_id: i.savingId,
        p_from: i.from,
        p_balance: i.balanceAgorot,
        p_amount: i.amountAgorot,
        p_on: i.on,
        p_note: i.note,
      });
      if (error) throw error;
    },
    onSettled: (_r, _e, i) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.saving(i.savingId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions(i.savingId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.savings });
    },
  });
}

/** "The balance is already right": the estimate starts counting again from today; nothing is recorded. */
export function useConfirmBalance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ savingId, on }: { savingId: string; on: string }): Promise<void> => {
      // Only while the estimate is on: the partner may have just turned it off.
      const { data, error } = await supabase
        .from('savings')
        .update({ est_from: on })
        .eq('id', savingId)
        .not('est_annual_pct', 'is', null)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('ESTIMATE_STALE');
    },
    onSettled: (_r, _e, { savingId }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.saving(savingId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.savings });
    },
  });
}
