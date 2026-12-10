export type LocationType = 'bank_account' | 'deposit' | 'money_market_fund' | 'provident_fund' | 'study_fund' | 'other';

export type TransactionKind = 'opening' | 'deposit' | 'withdrawal' | 'gain' | 'loss';

export type MemberRole = 'owner' | 'member';

export interface Household {
  id: string;
  name: string;
  invite_code: string;
  created_by: string | null;
  created_at: string;
}

export interface Member {
  user_id: string;
  role: MemberRole;
  display_name: string;
  joined_at: string;
}

export interface SavingInput {
  purpose: string;
  location_type: LocationType;
  institution: string;
  notes: string | null;
  /** Optional goal; null means "no goal". */
  goal_agorot: number | null;
  /** Optional target date (YYYY-MM-DD); only set together with goal_agorot. */
  goal_date: string | null;
  /** Linked Gemel-Net fund (provident/study funds only). Omitted = leave unchanged. */
  fund_id?: number | null;
  fund_name?: string | null;
  /** Last official month (YYYYMM) already applied to this saving. */
  fund_synced_through?: number | null;
  /** Estimated yearly growth in percent (money market funds only). Omitted = leave unchanged. */
  est_annual_pct?: number | null;
  /** The day the estimate was turned on (YYYY-MM-DD); set and cleared together with the rate. */
  est_from?: string | null;
  /** The list it belongs to; null = none. Omitted = leave unchanged. */
  list_id?: string | null;
}

export interface SavingList {
  id: string;
  household_id: string;
  name: string;
  /** Manual order; null = never moved, shown last. */
  sort_index: number | null;
  created_at: string;
}

export interface SavingWithBalance extends SavingInput {
  id: string;
  household_id: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  /** Manual order within its list; null = never moved, shown last. */
  sort_index?: number | null;
  balance_agorot: number;
  /** Sum of revaluation gains minus losses. */
  gains_agorot: number;
}

export interface Transaction {
  id: string;
  saving_id: string;
  kind: TransactionKind;
  amount_agorot: number;
  occurred_on: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
  author_name: string | null;
}
