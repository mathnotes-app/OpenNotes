import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { clock } from '../editor/ExportProgressPanel';
import { useTheme } from '../../hooks/useTheme';
import type { ActiveTransfer } from '../../hooks/useLibraryTransfer';
import { t } from '../../i18n';
import type { LibraryProgressState } from '../../services/portable/libraryJob';

function phaseLabel(state: LibraryProgressState): string {
  switch (state.phase) {
    case 'preparing': return t.portable.preparing;
    case 'finishing': return t.portable.finishing;
    case 'sharing': return t.portable.sharing;
    case 'notebooks': return state.current || t.portable.preparing;
  }
}

/** Progress for "Export all notes" and "Import notes", in the style of the PDF export panel. */
export function LibraryJobPanel({ transfer, onCancel }: { transfer: ActiveTransfer | null; onCancel: () => void }) {
  return <Modal visible={!!transfer} transparent animationType="fade" statusBarTranslucent
    onRequestClose={() => { if (transfer?.job.progress.phase !== 'sharing') onCancel(); }}>
    {transfer ? <PanelCard transfer={transfer} onCancel={onCancel} /> : null}
  </Modal>;
}

function PanelCard({ transfer, onCancel }: { transfer: ActiveTransfer; onCancel: () => void }) {
  const { colors } = useTheme();
  const { job, kind } = transfer;
  // Stable per job, so React does not resubscribe on every render.
  const subscribe = useCallback((listener: () => void) => job.subscribe(listener), [job]);
  const state = useSyncExternalStore(subscribe, () => job.progress);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - job.started) / 1000));
  const measured = state.phase === 'notebooks' && state.total > 0;
  const title = kind === 'export' ? t.portable.exportTitle : t.portable.importTitle;
  return <View style={[styles.overlay, { backgroundColor: colors.overlayScrim }]}>
    <View style={[styles.card, { backgroundColor: colors.surfaceElevated }]} testID="library-transfer-progress"
      accessibilityViewIsModal>
      <View style={styles.line}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.number, { color: colors.textSecondary }]}>{t.portable.elapsed(clock(elapsed))}</Text>
      </View>
      <Text accessibilityLiveRegion="polite" numberOfLines={2} style={{ color: colors.text, fontSize: 16 }}>
        {phaseLabel(state)}
      </Text>
      {measured ? <>
        <View accessibilityRole="progressbar" accessibilityLabel={title}
          accessibilityValue={{ min: 0, now: state.done, max: state.total }}
          style={[styles.track, { backgroundColor: colors.accentMuted }]}>
          <View style={{ height: 6, backgroundColor: colors.accent, width: `${(100 * state.done) / state.total}%` }} />
        </View>
        <Text style={[styles.number, { color: colors.text }]}>{t.portable.progressCount(state.done, state.total)}</Text>
      </> : <ActivityIndicator color={colors.accent} />}
      {state.phase !== 'sharing' && <Pressable testID="cancel-library-transfer" onPress={onCancel} accessibilityRole="button"
        accessibilityLabel={t.common.cancel}
        style={({ pressed }) => [styles.cancel, { backgroundColor: colors.surfaceMuted, opacity: pressed ? 0.6 : 1 }]}>
        <Text style={{ color: colors.text, fontWeight: '600' }}>{t.common.cancel}</Text>
      </Pressable>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 370, padding: 20, borderRadius: 20, gap: 13 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 19, fontWeight: '700', flexShrink: 1 },
  number: { fontSize: 14, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
});
