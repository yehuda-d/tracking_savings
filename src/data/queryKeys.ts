export const queryKeys = {
  household: ['household'] as const,
  members: ['members'] as const,
  savings: ['savings'] as const,
  lists: ['lists'] as const,
  saving: (id: string) => ['saving', id] as const,
  transactions: (savingId: string) => ['transactions', savingId] as const,
  fundYields: (fundId: number | null) => ['fund-yields', fundId] as const,
};
