import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { useApplyEstimate } from '@/data/savings';
import { formatDateHe, todayLocalISO } from '@/lib/dates';
import { toHebrewError } from '@/lib/errors';
import { estimateStatus } from '@/lib/estimate';
import { formatAgorot, formatSignedAgorot } from '@/lib/money';
import type { SavingWithBalance, Transaction } from '@/lib/types';
import { row } from '@/theme/rtl';
import { colors, space } from '@/theme/tokens';

import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';

const ltr = (s: string) => `‎${s}‎`;

export interface EstimateCardProps {
  saving: SavingWithBalance;
  transactions: Transaction[] | undefined;
  /** Opens the regular revaluation sheet. */
  onEnterExact: () => void;
}

/** For a money market fund with a yearly rate: offers to record the estimated growth about once a month. */
export function EstimateCard({ saving, transactions, onEnterExact }: EstimateCardProps) {
  const apply = useApplyEstimate();
  const pct = saving.est_annual_pct ?? null;
  const from = saving.est_from ?? null;
  if (saving.location_type !== 'money_market_fund' || pct === null || from === null || !transactions) return null;

  const today = todayLocalISO();
  const s = estimateStatus({ pct, from, transactions, today });

  if (s.state !== 'due') {
    return (
      <View style={styles.muted}>
        <MaterialCommunityIcons name="calculator-variant-outline" size={16} color={colors.textMuted} />
        <AppText size="xs" color={colors.textMuted} style={styles.flex}>
          {`הערכה אוטומטית לפי ${pct}% בשנה${s.state === 'waiting' ? ` · ההצעה הבאה ב-${formatDateHe(s.nextOn)}` : ''}`}
        </AppText>
      </View>
    );
  }
  // The saving and its history load separately; wait until both show the same state.
  if (s.balanceAgorot !== saving.balance_agorot) return null;

  return (
    <Card style={styles.card}>
      <View style={styles.titleRow}>
        <MaterialCommunityIcons name="calculator-variant-outline" size={22} color={colors.primary} />
        <AppText weight="bold" style={styles.flex}>
          הערכת שווי חדשה
        </AppText>
      </View>
      <AppText>
        {`שווי משוער היום: ${ltr(formatAgorot(s.newValueAgorot))} · `}
        <AppText weight="bold" color={colors.positive}>
          {ltr(formatSignedAgorot(s.deltaAgorot, 'gain'))}
        </AppText>
      </AppText>
      <AppText size="xs" color={colors.textMuted}>
        {`לפי ${pct}% בשנה, מאז ${formatDateHe(s.anchor)}. זו הערכה, והסכום בבנק יכול להיות קצת שונה.`}
      </AppText>
      {apply.error ? <AppText color={colors.negative}>{toHebrewError(apply.error)}</AppText> : null}
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button
            title="אישור ההערכה"
            loading={apply.isPending}
            onPress={() =>
              apply.mutate({
                savingId: saving.id,
                from: s.anchor,
                balanceAgorot: s.balanceAgorot,
                amountAgorot: s.deltaAgorot,
                on: today,
                note: `הערכה לפי ${pct}% בשנה`,
              })
            }
          />
        </View>
        <View style={styles.flex}>
          <Button title="הזנת סכום מדויק" variant="ghost" disabled={apply.isPending} onPress={onEnterExact} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: space(2), borderWidth: 1.5, borderColor: colors.primarySoft },
  titleRow: { flexDirection: row, alignItems: 'center', gap: space(2) },
  buttons: { flexDirection: row, gap: space(2), marginTop: space(1) },
  muted: { flexDirection: row, alignItems: 'center', gap: space(1.5), paddingHorizontal: space(1) },
});
