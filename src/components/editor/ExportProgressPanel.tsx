import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { PDFUtilsModule } from '../../services/pdfUtilsModule';
import type { ExportProgress } from '../../services/exportProgress';

/** Elapsed time as "m:ss" for the export progress panels. */
export function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function ExportProgressPanel({ job, cancel }: { job: ExportProgress; cancel: () => void }) {
  const { colors } = useTheme();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let pending = false;
    const timer = setInterval(() => {
      setNow(Date.now());
      const read = PDFUtilsModule?.exportWriteProgress;
      if (pending || !read || !job.step.nativeID) return;
      pending = true;
      void job.poll(read).catch(error => {
        if (__DEV__) console.warn('PDF progress unavailable', error);
      }).finally(() => { pending = false; });
    }, 250);
    return () => clearInterval(timer);
  }, [job]);

  const { label, done, total, sharing } = job.step;
  const elapsed = Math.max(0, Math.floor((now - job.started) / 1000));
  const idle = Math.floor((now - job.changed) / 1000);
  const measured = total && done !== undefined ? { done, total } : null;
  return (
    <View style={[styles.overlay, { backgroundColor: colors.overlayScrim }]} accessibilityViewIsModal>
      <View style={[styles.card, { backgroundColor: colors.surfaceElevated }]} testID="pdf-export-progress">
        <View style={styles.line}>
          <Text style={[styles.title, { color: colors.text }]}>{sharing ? 'PDF ready' : 'Exporting PDF'}</Text>
          <Text style={[styles.number, { color: colors.textSecondary }]}>{clock(elapsed)} elapsed</Text>
        </View>
        <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontSize: 16 }}>
          {measured && measured.done === measured.total ? 'Finishing this step' : label}
        </Text>
        {measured ? <>
          <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, now: measured.done, max: measured.total }}
            style={[styles.track, { backgroundColor: colors.accentMuted }]}>
            <View style={{ height: 6, backgroundColor: colors.accent, width: `${100 * measured.done / measured.total}%` }} />
          </View>
          <Text style={[styles.number, { color: colors.text }]}>{measured.done} of {measured.total} pages</Text>
        </> : <View style={styles.line}>
          <ActivityIndicator color={colors.accent} />
          <Text style={{ flex: 1, color: colors.textSecondary }}>{job.pages} {job.pages === 1 ? 'page' : 'pages'} in export</Text>
        </View>}
        {idle >= 10 && !sharing && <Text style={{ color: colors.textSecondary }}>
          No new progress reported for {idle}s. Your original notebook is unchanged by export.
        </Text>}
        {!sharing && <Pressable testID="cancel-pdf-export" onPress={cancel} accessibilityRole="button"
          style={({ pressed }) => [styles.cancel, { backgroundColor: colors.surfaceMuted, opacity: pressed ? 0.6 : 1 }]}>
          <Text style={{ color: colors.text, fontWeight: '600' }}>{t.common.cancel}</Text>
        </Pressable>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 10000, alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 370, padding: 20, borderRadius: 20, gap: 13 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 19, fontWeight: '700' },
  number: { fontSize: 14, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
});
