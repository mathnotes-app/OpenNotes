import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePreferences } from '../../hooks/Preferences';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { radius, spacing } from '../../theme/spacing';
import { PAGE_DIRECTIONS, SMOOTHING_LEVELS } from '../../utils/inkPreferences';

/** Handwriting smoothing and page layout settings for the preferences sheet. */
export function WritingPreferences() {
  const { smoothing, setSmoothing, pageDirection, setPageDirection } = usePreferences();
  return <>
    <Segmented title={t.writing.smoothing} detail={t.writing.smoothingDetail} testID="smoothing"
      options={SMOOTHING_LEVELS} labels={t.writing.smoothingLevels} value={smoothing} onChange={setSmoothing} />
    <Segmented title={t.writing.pageLayout} detail={t.writing.pageLayoutDetail} testID="page-direction"
      options={PAGE_DIRECTIONS} labels={t.writing.pageDirections} value={pageDirection} onChange={setPageDirection} />
  </>;
}

function Segmented<T extends string>({ title, detail, testID, options, labels, value, onChange }: {
  title: string; detail: string; testID: string; options: readonly T[];
  labels: Record<T, string>; value: T; onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return <View style={[styles.section, { borderTopColor: theme.colors.divider }]}>
    <Text style={[styles.label, { color: theme.colors.text }]}>{title}</Text>
    <Text style={[styles.caption, { color: theme.colors.textSecondary }]}>{detail}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={title}
      style={[styles.segment, { backgroundColor: theme.colors.surfaceMuted }]}>
      {options.map(option => {
        const selected = option === value;
        return <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: selected }}
          testID={`${testID}-${option}`} onPress={() => onChange(option)}
          style={[styles.choice, selected && { backgroundColor: theme.colors.surfaceElevated }]}>
          <Text numberOfLines={1} style={{ color: theme.colors.text, fontWeight: selected ? '600' : '400' }}>
            {labels[option]}
          </Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  section: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: spacing.lg, paddingTop: spacing.lg },
  label: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 13, marginTop: 4 },
  segment: { flexDirection: 'row', padding: 3, borderRadius: radius.md, marginTop: spacing.sm },
  choice: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 40, borderRadius: radius.sm },
});
