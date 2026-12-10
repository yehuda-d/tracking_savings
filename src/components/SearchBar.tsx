import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { locationIcon, locationLabel } from '@/lib/locationTypes';
import type { LocationType } from '@/lib/types';
import { row, textStart } from '@/theme/rtl';
import { colors, font, fontSize, radius, space } from '@/theme/tokens';

import { Chip } from './Chip';

export interface SearchBarProps {
  query: string;
  type: LocationType | null;
  /** Types the household actually has. */
  types: LocationType[];
  open: boolean;
  onOpen: () => void;
  onQuery: (query: string) => void;
  onType: (type: LocationType | null) => void;
  /** Clears everything and returns to the regular view. */
  onClose: () => void;
}

export function SearchBar({ query, type, types, open, onOpen, onQuery, onType, onClose }: SearchBarProps) {
  return (
    <View style={styles.wrap}>
      <View style={[styles.box, open && styles.boxOpen]}>
        <MaterialCommunityIcons name="magnify" size={22} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={onQuery}
          onFocus={onOpen}
          placeholder="חיפוש: שם, בנק, קרן או מספר"
          placeholderTextColor="#94A3B8"
          accessibilityLabel="חיפוש חסכונות"
          returnKeyType="search"
          autoCorrect={false}
          style={styles.input}
        />
        {open ? (
          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel="סגירת החיפוש"
            hitSlop={10}
          >
            <MaterialCommunityIcons name="close" size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {open && types.length > 1 ? (
        <View style={styles.chips} accessibilityRole="radiogroup">
          <Chip label="הכול" selected={type === null} onPress={() => onType(null)} />
          {types.map((t) => (
            <Chip
              key={t}
              label={locationLabel(t)}
              icon={locationIcon(t)}
              selected={type === t}
              onPress={() => onType(type === t ? null : t)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space(2), marginBottom: space(3) },
  box: {
    flexDirection: row,
    alignItems: 'center',
    gap: space(2),
    minHeight: 48,
    paddingHorizontal: space(4),
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  boxOpen: { borderColor: colors.primary },
  input: {
    flex: 1,
    minHeight: 44,
    fontFamily: font.regular,
    fontSize: fontSize.md,
    color: colors.text,
    textAlign: textStart,
    writingDirection: 'rtl',
  },
  // Wraps instead of scrolling sideways: at most seven chips, and all stay visible.
  chips: { flexDirection: row, flexWrap: 'wrap', gap: space(2) },
});
