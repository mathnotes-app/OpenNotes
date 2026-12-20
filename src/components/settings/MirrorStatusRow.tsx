import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import type { SlotState } from '../../services/portable/pdfMirror';
import { radius, spacing } from '../../theme/spacing';
import { statusLines } from './mirrorStatusText';

/** Last save, progress or error for one PDF destination, with "Save PDFs now". */
export function MirrorStatusRow({ state, onSaveNow, testID }: { state: SlotState; onSaveNow: () => void; testID: string }) {
  const theme = useTheme();
  const lines = statusLines(t.portable, state.status, state.syncing);
  return <View style={styles.stack}>
    <Text testID={`${testID}-status`} accessibilityLiveRegion="polite"
      style={[styles.headline, { color: lines.isError ? theme.colors.destructive : theme.colors.textSecondary }]}>
      {lines.headline}
    </Text>
    {lines.notes.map(line => <Text key={line} style={[styles.note, { color: theme.colors.textSecondary }]}>{line}</Text>)}
    <Pressable testID={`${testID}-save-now`} accessibilityRole="button" accessibilityLabel={t.portable.saveNow}
      accessibilityState={{ disabled: state.syncing }} disabled={state.syncing} onPress={onSaveNow}
      style={({ pressed }) => [styles.button, { backgroundColor: theme.colors.surfaceMuted, opacity: state.syncing ? 0.5 : pressed ? 0.6 : 1 }]}>
      <Text style={[styles.buttonText, { color: theme.colors.accent }]}>{t.portable.saveNow}</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  stack: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  headline: { fontSize: 14 },
  note: { fontSize: 13 },
  button: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md },
  buttonText: { fontSize: 15, fontWeight: '600' },
});
