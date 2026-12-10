import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { locationIcon, locationLabel } from '@/lib/locationTypes';
import type { SavingWithBalance } from '@/lib/types';
import { row } from '@/theme/rtl';
import { colors, space } from '@/theme/tokens';

import { AmountText } from './AmountText';
import { AppText } from './AppText';
import { Card } from './Card';
import { GoalLine } from './GoalProgress';

export interface SavingCardProps {
  saving: SavingWithBalance;
  /** Shown in search results, where the list titles are gone. */
  listName?: string;
  onPress: () => void;
  /** Screen readers can't drag: they get "move up" / "move down" actions instead. */
  onMove?: (direction: 'up' | 'down') => void;
}

export function SavingCard({ saving, listName, onPress, onMove }: SavingCardProps) {
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={saving.purpose}
      accessibilityHint={onMove ? 'לחיצה ארוכה וגרירה משנות את הסדר' : undefined}
      accessibilityActions={
        onMove
          ? [
              { name: 'moveUp', label: 'הזזה למעלה' },
              { name: 'moveDown', label: 'הזזה למטה' },
            ]
          : undefined
      }
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'moveUp') onMove?.('up');
        if (e.nativeEvent.actionName === 'moveDown') onMove?.('down');
      }}
      style={styles.card}
    >
      <View style={styles.cardRow}>
        <View style={styles.iconBubble}>
          <MaterialCommunityIcons name={locationIcon(saving.location_type)} size={24} color={colors.primary} />
        </View>
        <View style={styles.cardText}>
          <AppText weight="bold" size="lg">
            {saving.purpose}
          </AppText>
          <AppText color={colors.textMuted} size="sm">
            {locationLabel(saving.location_type)} · {saving.institution}
          </AppText>
          {listName ? (
            <AppText color={colors.primary} size="xs">
              {`ברשימה: ${listName}`}
            </AppText>
          ) : null}
        </View>
        <AmountText agorot={saving.balance_agorot} size="lg" />
      </View>
      {saving.goal_agorot ? <GoalLine balanceAgorot={saving.balance_agorot} goalAgorot={saving.goal_agorot} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: space(4) },
  cardRow: { flexDirection: row, alignItems: 'center', gap: space(3) },
  iconBubble: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1, gap: 2 },
});
