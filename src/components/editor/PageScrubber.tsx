import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { spacing } from '../../theme/spacing';
import { scrubFraction, scrubPageIndex } from '../../utils/pageNavigation';

const THUMB = 26;

/**
 * Drag across the track to move through pages. Each page change while
 * dragging calls onScrub at most once per frame; releasing calls onCommit.
 */
export function PageScrubber({ currentPage, pageCount, onScrub, onCommit }: {
  currentPage: number; pageCount: number; onScrub: (pageIndex: number) => void; onCommit: (pageIndex: number) => void;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [dragPage, setDragPage] = useState<number | null>(null);
  const latest = useRef({ width, pageCount, onScrub, onCommit, currentPage });
  latest.current = { width, pageCount, onScrub, onCommit, currentPage };
  const drag = useRef({ startX: 0, page: 0, frame: 0, scrubbed: -1, origin: 0 });

  const pan = useMemo(() => {
    const track = () => Math.max(1, latest.current.width - THUMB);
    const choose = (x: number) => {
      const page = scrubPageIndex(x - THUMB / 2, track(), latest.current.pageCount);
      if (page === drag.current.page) return;
      drag.current.page = page;
      setDragPage(page);
      if (drag.current.frame) return;
      drag.current.frame = requestAnimationFrame(() => {
        drag.current.frame = 0;
        if (drag.current.scrubbed === drag.current.page) return;
        drag.current.scrubbed = drag.current.page;
        latest.current.onScrub(drag.current.page);
      });
    };
    const finish = (commit: boolean) => {
      if (drag.current.frame) cancelAnimationFrame(drag.current.frame);
      drag.current.frame = 0;
      setDragPage(null);
      if (commit) latest.current.onCommit(drag.current.page);
      else latest.current.onScrub(drag.current.origin);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.pageCount > 1,
      onMoveShouldSetPanResponder: () => latest.current.pageCount > 1,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: event => {
        const origin = latest.current.currentPage;
        drag.current = { startX: event.nativeEvent.locationX, page: -1, frame: 0, scrubbed: origin, origin };
        choose(drag.current.startX);
      },
      onPanResponderMove: (_event, gesture) => choose(drag.current.startX + gesture.dx),
      onPanResponderRelease: () => finish(true),
      onPanResponderTerminate: () => finish(false),
    });
  }, []);

  const shown = dragPage ?? currentPage;
  const offset = Math.max(0, width - THUMB) * scrubFraction(shown, pageCount);
  const step = (delta: number) => {
    const next = Math.max(0, Math.min(pageCount - 1, currentPage + delta));
    if (next !== currentPage) onCommit(next);
  };
  return <View style={styles.wrap}>
    <View style={styles.labels}>
      <Text style={[styles.label, { color: theme.colors.textSecondary }]}>1</Text>
      <Text testID="page-scrubber-label" style={[styles.current, { color: theme.colors.text }]}>
        {t.preferences.pagePosition(shown + 1, pageCount)}
      </Text>
      <Text style={[styles.label, { color: theme.colors.textSecondary }]}>{pageCount}</Text>
    </View>
    <View testID="page-scrubber" accessible accessibilityRole="adjustable" accessibilityLabel={t.pageNav.scrub}
      accessibilityValue={{ min: 1, max: pageCount, now: shown + 1, text: t.preferences.pagePosition(shown + 1, pageCount) }}
      accessibilityState={{ disabled: pageCount < 2 }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => step(nativeEvent.actionName === 'increment' ? 1 : nativeEvent.actionName === 'decrement' ? -1 : 0)}
      onLayout={event => setWidth(event.nativeEvent.layout.width)} {...pan.panHandlers} style={styles.touch}>
      <View pointerEvents="none" style={[styles.track, { backgroundColor: theme.colors.textTertiary }]} />
      <View pointerEvents="none" style={[styles.fill, { width: offset, backgroundColor: theme.colors.accent }]} />
      <View pointerEvents="none" style={[styles.thumb, { left: offset, backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.accent }]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.md },
  labels: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, minWidth: 24 },
  current: { fontSize: 14, fontWeight: '600' },
  touch: { height: 44, justifyContent: 'center' },
  track: { position: 'absolute', left: THUMB / 2, right: THUMB / 2, height: 4, borderRadius: 2, opacity: 0.5 },
  fill: { position: 'absolute', left: THUMB / 2, height: 4, borderRadius: 2 },
  thumb: { position: 'absolute', width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 3 },
});
