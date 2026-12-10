import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';

import type { HomeRow } from '@/lib/savingLists';
import { formatAgorot } from '@/lib/money';
import { forwardIcon, row } from '@/theme/rtl';
import { colors, space } from '@/theme/tokens';

import { AmountText } from './AmountText';
import { AppText } from './AppText';

export interface ListHeaderProps {
  header: Extract<HomeRow, { type: 'header' }>;
  onToggle: () => void;
  /** Missing for the "no list" group, which can't be renamed or deleted. */
  onMenu?: () => void;
}

export function ListHeader({ header, onToggle, onMenu }: ListHeaderProps) {
  const name = header.list?.name ?? 'בלי רשימה';
  return (
    <View style={styles.header}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={
          header.count > 0
            ? `${name}, ${header.count === 1 ? 'חיסכון אחד' : `${header.count} חסכונות`}, ${formatAgorot(header.totalAgorot)}`
            : name
        }
        accessibilityState={{ expanded: !header.collapsed }}
        style={styles.title}
      >
        <MaterialCommunityIcons
          name={header.collapsed ? forwardIcon : 'chevron-down'}
          size={24}
          color={colors.textMuted}
        />
        <AppText weight="bold" color={header.list ? colors.text : colors.textMuted} style={styles.name}>
          {name}
          {header.collapsed && header.count > 0 ? ` (${header.count})` : ''}
        </AppText>
        {header.count > 0 ? <AmountText agorot={header.totalAgorot} size="md" /> : null}
      </Pressable>
      {onMenu ? (
        <Pressable
          onPress={onMenu}
          accessibilityRole="button"
          accessibilityLabel={`אפשרויות לרשימה ${name}`}
          hitSlop={10}
        >
          <MaterialCommunityIcons name="dots-vertical" size={24} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: row, alignItems: 'center', gap: space(2), marginTop: space(2) },
  title: { flex: 1, flexDirection: row, alignItems: 'center', gap: space(1), minHeight: 44 },
  name: { flex: 1 },
});
