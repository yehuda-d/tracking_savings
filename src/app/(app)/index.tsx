import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { AmountText } from '@/components/AmountText';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { DraggableRows } from '@/components/DraggableRows';
import { ListDialog, type ListDialogTarget } from '@/components/ListDialog';
import { ListHeader } from '@/components/ListHeader';
import { SavingCard } from '@/components/SavingCard';
import { Screen } from '@/components/Screen';
import { SearchBar } from '@/components/SearchBar';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { useMyHousehold } from '@/data/household';
import { useLists, usePlaceSaving } from '@/data/lists';
import { useSavings } from '@/data/savings';
import { useCollapsedLists } from '@/hooks/useCollapsedLists';
import { toHebrewError } from '@/lib/errors';
import { LOCATION_TYPES } from '@/lib/locationTypes';
import { buildRows, dropTarget, filterSavings, inOrder, neighbourTarget, type HomeRow } from '@/lib/savingLists';
import type { LocationType, SavingList, SavingWithBalance } from '@/lib/types';
import { physicalLeft } from '@/theme/rtl';
import { colors, radius, shadow, space } from '@/theme/tokens';

export default function Home() {
  const router = useRouter();
  const household = useMyHousehold();
  const savings = useSavings();
  const lists = useLists();
  const place = usePlaceSaving();
  const [collapsed, toggleCollapsed] = useCollapsedLists();
  const [dialog, setDialog] = useState<ListDialogTarget | null>(null);
  const [searchOpen, setSearching] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [query, setQuery] = useState('');
  const [type, setType] = useState<LocationType | null>(null);
  const justDragged = useRef(false);

  const all = savings.data ?? [];
  const allLists = inOrder(lists.data ?? []);
  const searching = searchOpen && all.length > 0;
  const rows = buildRows(all, allLists, collapsed);
  const closeSearch = () => {
    setSearching(false);
    setQuery('');
    setType(null);
  };

  // Android back closes the search before leaving the screen.
  useEffect(() => {
    if (!searching) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeSearch();
      return true;
    });
    return () => sub.remove();
  });
  const total = all.reduce((sum, s) => sum + s.balance_agorot, 0);
  const openNew = (listId?: string) =>
    router.push(listId ? { pathname: '/saving/new', params: { listId } } : '/saving/new');
  const openSaving = (id: string) => {
    // On the web, releasing a dragged card also counts as a click on it.
    if (justDragged.current) return;
    router.push({ pathname: '/saving/[id]', params: { id } });
  };

  const settingsButton = (
    <Pressable
      onPress={() => router.push('/settings')}
      accessibilityRole="button"
      accessibilityLabel="הגדרות"
      hitSlop={12}
      style={styles.iconButton}
    >
      <MaterialCommunityIcons name="cog-outline" size={24} color={colors.text} />
    </Pressable>
  );

  const renderRow = (r: HomeRow) => {
    if (r.type === 'saving') {
      return (
        <SavingCard
          saving={r.saving}
          onPress={() => openSaving(r.saving.id)}
          onMove={(direction) => {
            const t = neighbourTarget(rows, r.key, direction);
            if (t) place.mutate({ savingId: r.key, listId: t.listId, beforeId: t.beforeId });
          }}
        />
      );
    }
    if (r.type === 'add') {
      return <Button title="חיסכון ברשימה" icon="plus" variant="ghost" compact onPress={() => openNew(r.listId)} />;
    }
    const { list } = r;
    const at = allLists.findIndex((l) => l.id === list?.id);
    return (
      <ListHeader
        header={r}
        onToggle={() => toggleCollapsed(list?.id ?? 'none')}
        onMenu={list ? () => setDialog({ list, isFirst: at === 0, isLast: at === allLists.length - 1 }) : undefined}
      />
    );
  };

  const refresh = () => {
    void savings.refetch();
    void lists.refetch();
    void household.refetch();
  };
  // The spinner shows only for a pull, not for every background refresh (e.g. after a move).
  const pull = () => {
    setPulling(true);
    void Promise.allSettled([savings.refetch(), lists.refetch(), household.refetch()]).then(() => setPulling(false));
  };
  const failed = [savings, lists].find((q) => q.isError && !q.data);
  let body;
  if (failed) body = <ErrorState message={toHebrewError(failed.error)} onRetry={refresh} />;
  else if (savings.isPending || lists.isPending) body = <LoadingState />;
  else if (searching)
    body = (
      <SearchResults
        results={searchOrder(filterSavings(all, query, type), allLists)}
        listName={(s) => allLists.find((l) => l.id === s.list_id)?.name}
        onOpen={openSaving}
      />
    );
  else
    body = (
      <DraggableRows
        rows={rows}
        canDrag={(r) => r.type === 'saving'}
        renderRow={renderRow}
        snap={(rest, slot) => dropTarget(rest, slot).slot}
        onDrop={(r, rest, slot) => {
          const { listId, beforeId } = dropTarget(rest, slot);
          place.mutate({ savingId: r.key, listId, beforeId });
        }}
        onDragEnd={() => {
          justDragged.current = true;
          setTimeout(() => {
            justDragged.current = false;
          }, 300);
        }}
        refreshControl={
          <RefreshControl refreshing={pulling} onRefresh={pull} tintColor={colors.primary} />
        }
        header={
          <>
            <TotalCard total={total} count={all.length} />
            {place.error ? (
              <Pressable onPress={() => place.reset()} accessibilityRole="button" accessibilityHint="לחיצה מסתירה את ההודעה">
                <AppText color={colors.negative}>{`${toHebrewError(place.error)} · הסדר לא נשמר`}</AppText>
              </Pressable>
            ) : null}
            {all.length === 0 ? (
              <EmptyState
                title="עדיין אין חסכונות"
                subtitle="מוסיפים חיסכון ראשון ומתחילים לעקוב"
                action={<Button title="הוספת חיסכון ראשון" icon="plus" onPress={() => openNew()} />}
              />
            ) : null}
          </>
        }
        footer={
          all.length > 0 || allLists.length > 0 ? (
            <View style={styles.footer}>
              <Button
                title="רשימה חדשה"
                icon="playlist-plus"
                variant="secondary"
                compact
                onPress={() => setDialog('new')}
              />
              {all.length > 1 ? (
                <AppText size="xs" color={colors.textMuted} align="center">
                  לחיצה ארוכה על חיסכון וגרירה משנות את הסדר
                </AppText>
              ) : null}
            </View>
          ) : null
        }
      />
    );

  return (
    <Screen title={household.data?.name ?? 'החסכונות שלנו'} right={settingsButton}>
      {all.length > 0 ? (
        <SearchBar
          query={query}
          type={type}
          types={LOCATION_TYPES.filter((t) => all.some((s) => s.location_type === t))}
          open={searching}
          onOpen={() => setSearching(true)}
          onQuery={setQuery}
          onType={setType}
          onClose={closeSearch}
        />
      ) : null}
      {body}
      {all.length > 0 && !searching ? (
        <Pressable
          onPress={() => openNew()}
          accessibilityRole="button"
          accessibilityLabel="חיסכון חדש"
          style={({ pressed }) => [styles.fab, physicalLeft(space(5)), pressed && styles.fabPressed]}
        >
          <MaterialCommunityIcons name="plus" size={30} color={colors.primaryText} />
        </Pressable>
      ) : null}
      <ListDialog target={dialog} onClose={() => setDialog(null)} />
    </Screen>
  );
}

/** Results in the same order as on the home screen: list by list, collapsed ones included. */
function searchOrder(found: SavingWithBalance[], lists: SavingList[]): SavingWithBalance[] {
  return buildRows(found, lists, new Set(), { ignoreCollapsed: true }).flatMap((r) =>
    r.type === 'saving' ? [r.saving] : [],
  );
}

function SearchResults({
  results,
  listName,
  onOpen,
}: {
  results: SavingWithBalance[];
  listName: (s: SavingWithBalance) => string | undefined;
  onOpen: (id: string) => void;
}) {
  if (results.length === 0) {
    return <EmptyState icon="magnify-close" title="לא נמצאו חסכונות" subtitle="אפשר לנסות מילה אחרת או סוג אחר" />;
  }
  return (
    <ScrollView
      contentContainerStyle={styles.results}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      {results.map((s) => (
        <SavingCard key={s.id} saving={s} listName={listName(s)} onPress={() => onOpen(s.id)} />
      ))}
    </ScrollView>
  );
}

function TotalCard({ total, count }: { total: number; count: number }) {
  return (
    <View style={styles.total}>
      <View style={styles.totalDecor} />
      <AppText color={colors.primarySoft} weight="medium">
        סה״כ חסכונות
      </AppText>
      <AmountText agorot={total} size="xl" color={colors.primaryText} />
      <AppText color={colors.primarySoft} size="sm">
        {count === 1 ? 'חיסכון אחד' : `${count} חסכונות`}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  results: { paddingBottom: space(28), gap: space(3) },
  footer: { gap: space(2), marginTop: space(2) },
  iconButton: { padding: space(1) },
  total: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    padding: space(6),
    gap: space(1),
    overflow: 'hidden',
    ...shadow,
  },
  totalDecor: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.08)',
    top: -60,
    ...physicalLeft(-50),
  },
  fab: {
    position: 'absolute',
    bottom: space(8),
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
    shadowOpacity: 0.2,
    elevation: 6,
  },
  fabPressed: { transform: [{ scale: 0.95 }] },
});
