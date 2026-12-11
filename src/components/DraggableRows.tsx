import { cloneElement, useEffect, useRef, useState, type ComponentRef, type ReactElement, type ReactNode } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type RefreshControlProps,
} from 'react-native';
// The gesture handler's ScrollView takes part in the same gesture arbitration as the drag handles.
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';

import { colors, shadow, space } from '@/theme/tokens';

const LONG_PRESS_MS = 350;
const ROW_GAP = space(3);
/** Dragging this close to the top or bottom edge scrolls. */
const EDGE = 90;
const SCROLL_STEP = 9;
/** Edge scrolling starts only after the finger moved this much, not as soon as a card near an edge is lifted. */
const SCROLL_AFTER = 24;

export interface DraggableRowsProps<T extends { key: string }> {
  rows: T[];
  canDrag: (row: T) => boolean;
  renderRow: (row: T) => ReactNode;
  /** Where a row dropped before index `slot` would really land. `rest` excludes the dragged row. */
  snap: (rest: T[], slot: number) => number;
  onDrop: (row: T, rest: T[], slot: number) => void;
  /** Called whenever a drag ends, also without a move. */
  onDragEnd?: () => void;
  header?: ReactNode;
  footer?: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
}

interface Drag<T> {
  key: string;
  /** Rows as they were when the drag began: an update from the other phone must not shift them mid-drag. */
  rows: T[];
  slot: number;
}

/**
 * A scrolling column whose rows are reordered by long press and drag. The held row follows the
 * finger and a line shows where it will land; the others stay still, so no gesture is cancelled
 * by a re-mounted row. Everything is rendered (no virtualization): meant for tens of rows.
 */
export function DraggableRows<T extends { key: string }>({
  rows,
  canDrag,
  renderRow,
  snap,
  onDrop,
  onDragEnd,
  header,
  footer,
  refreshControl,
}: DraggableRowsProps<T>) {
  const [drag, setDrag] = useState<Drag<T> | null>(null);
  const [offset] = useState(() => new Animated.Value(0));
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const layouts = useRef(new Map<string, { y: number; height: number }>());
  const scroll = useRef({ y: 0, contentHeight: 0, top: 0, height: 0 });
  const live = useRef<{ drag: Drag<T>; startScroll: number; translation: number; fingerY: number } | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stopTimer, []);

  function update() {
    const d = live.current;
    const own = d && layouts.current.get(d.drag.key);
    if (!d || !own) return;
    const dy = d.translation + scroll.current.y - d.startScroll;
    offset.setValue(dy);
    const center = own.y + own.height / 2 + dy;
    const rest = d.drag.rows.filter((r) => r.key !== d.drag.key);
    const above = rest.filter((r) => {
      const l = layouts.current.get(r.key);
      return l !== undefined && l.y + l.height / 2 < center;
    }).length;
    const slot = snap(rest, above);
    if (slot !== d.drag.slot) {
      d.drag = { ...d.drag, slot };
      setDrag(d.drag);
    }
  }

  function autoScroll() {
    const d = live.current;
    const s = scroll.current;
    if (!d || s.height === 0 || Math.abs(d.translation) < SCROLL_AFTER) return;
    const fromTop = d.fingerY - s.top;
    // Only toward the edge the finger is heading to (a card lifted near an edge and moved away must not scroll).
    const up = d.translation < 0;
    const step = up && fromTop < EDGE ? -SCROLL_STEP : !up && fromTop > s.height - EDGE ? SCROLL_STEP : 0;
    const y = Math.min(Math.max(s.y + step, 0), Math.max(s.contentHeight - s.height, 0));
    if (step === 0 || y === s.y) return;
    s.y = y;
    scroller.current?.scrollTo({ y, animated: false });
    update();
  }

  function begin(key: string, fingerY: number) {
    const index = rows.findIndex((r) => r.key === key);
    if (index === -1) return;
    frame.current?.measureInWindow((_x, y, _w, height) => {
      scroll.current.top = y;
      scroll.current.height = height;
    });
    const next = { key, rows, slot: index };
    live.current = { drag: next, startScroll: scroll.current.y, translation: 0, fingerY };
    offset.setValue(0);
    setDrag(next);
    stopTimer();
    timer.current = setInterval(autoScroll, 16);
  }

  function move(translation: number, fingerY: number) {
    if (!live.current) return;
    live.current.translation = translation;
    live.current.fingerY = fingerY;
    update();
  }

  function end(dropped: boolean) {
    const d = live.current;
    if (!d) return; // a tap or scroll that never became a drag
    live.current = null;
    stopTimer();
    setDrag(null);
    offset.setValue(0);
    const from = d.drag.rows.findIndex((r) => r.key === d.drag.key);
    const held = d.drag.rows[from];
    if (dropped && d.drag.slot !== from) {
      onDrop(
        held,
        d.drag.rows.filter((r) => r !== held),
        d.drag.slot,
      );
    }
    onDragEnd?.();
  }

  // Handed to every row once, so a re-render during the drag does not reconfigure the active gesture.
  const handlers = useRef({ begin, move, end });
  useEffect(() => {
    handlers.current = { begin, move, end };
  });
  const [stable] = useState(() => ({
    begin: (key: string, fingerY: number) => handlers.current.begin(key, fingerY),
    move: (translation: number, fingerY: number) => handlers.current.move(translation, fingerY),
    end: (dropped: boolean) => handlers.current.end(dropped),
  }));

  const shown = drag?.rows ?? rows;
  const rest = drag ? shown.filter((r) => r.key !== drag.key) : [];
  const lineBefore = drag ? rest[drag.slot]?.key : undefined;
  const lineAtEnd = drag !== null && drag.slot >= rest.length;

  return (
    <View ref={frame} style={styles.flex} collapsable={false}>
      <ScrollView
        ref={scroller}
        scrollEnabled={drag === null}
        onScroll={(e) => {
          if (!live.current) scroll.current.y = e.nativeEvent.contentOffset.y;
        }}
        onContentSizeChange={(_w, h) => {
          scroll.current.contentHeight = h;
        }}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        // Pull-to-refresh (Android's SwipeRefreshLayout) grabs a finger moving down at the top of
        // the list and cancels the drag, so it is off while a row is held.
        refreshControl={refreshControl ? cloneElement(refreshControl, { enabled: drag === null }) : undefined}
      >
        {header}
        <View style={styles.rows}>
          {shown.map((r) => {
            const held = r.key === drag?.key;
            return (
              <View
                key={r.key}
                // Never flattened: otherwise Android creates this view only when the held style
                // (zIndex) appears, re-parents the row under it and cancels the drag that just began.
                collapsable={false}
                style={held ? styles.heldRow : undefined}
                onLayout={(e: LayoutChangeEvent) => {
                  const { y, height } = e.nativeEvent.layout;
                  layouts.current.set(r.key, { y, height });
                }}
              >
                {lineBefore === r.key ? <View style={[styles.line, styles.lineTop]} /> : null}
                {canDrag(r) ? (
                  <DragHandle rowKey={r.key} onBegin={stable.begin} onMove={stable.move} onEnd={stable.end}>
                    <Animated.View
                      collapsable={false}
                      style={held ? [styles.held, { transform: [{ translateY: offset }, { scale: 1.03 }] }] : undefined}
                    >
                      {renderRow(r)}
                    </Animated.View>
                  </DragHandle>
                ) : (
                  renderRow(r)
                )}
              </View>
            );
          })}
          {lineAtEnd ? <View style={[styles.line, styles.lineBottom]} /> : null}
        </View>
        {footer}
      </ScrollView>
    </View>
  );
}

function DragHandle({
  rowKey,
  onBegin,
  onMove,
  onEnd,
  children,
}: {
  rowKey: string;
  onBegin: (key: string, fingerY: number) => void;
  onMove: (translation: number, fingerY: number) => void;
  onEnd: (dropped: boolean) => void;
  children: ReactNode;
}) {
  const pan = usePanGesture({
    activateAfterLongPress: LONG_PRESS_MS,
    maxPointers: 1,
    // Plain JS callbacks: they read layouts and React state, not shared values.
    runOnJS: true,
    disableReanimated: true,
    onActivate: (e) => onBegin(rowKey, e.absoluteY),
    onUpdate: (e) => onMove(e.translationY, e.absoluteY),
    onDeactivate: (e) => onEnd(!e.canceled),
    onFinalize: () => onEnd(false),
  });
  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      {children}
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: space(28), gap: ROW_GAP, flexGrow: 1 },
  rows: { gap: ROW_GAP },
  heldRow: { zIndex: 10, elevation: 10 },
  held: { ...shadow, shadowOpacity: 0.25 },
  line: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2, backgroundColor: colors.primary },
  lineTop: { top: -ROW_GAP / 2 - 2 },
  lineBottom: { bottom: -ROW_GAP / 2 - 2 },
});
