import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';

/**
 * A group of rows, separated by dividers, with an optional title. Sections
 * stack inside the Settings sheet and the note menu. A section whose rows all
 * render nothing is left out.
 */
export function SettingsSection({ title, children, testID }: { title?: string; children: React.ReactNode; testID?: string }) {
  const theme = useTheme();
  if (!React.Children.toArray(children).length) return null;
  return <View style={styles.section} testID={testID}>
    {title ? <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.colors.textSecondary }]}>{title}</Text> : null}
    <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.divider }]}>
      <RowGroup>{children}</RowGroup>
    </View>
  </View>;
}

/** Rows separated by dividers. Components that render several rows wrap them in this. */
export function RowGroup({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return <>
    {React.Children.toArray(children).map((row, index) => <View key={index}
      style={index > 0 && { borderTopColor: theme.colors.divider, borderTopWidth: StyleSheet.hairlineWidth }}>{row}</View>)}
  </>;
}

/** A row's label and optional detail line, for custom rows that match the built-in ones. */
export function RowCopy({ label, detail }: { label: string; detail?: string }) {
  const theme = useTheme();
  return <View style={styles.copy}>
    <Text style={[styles.label, { color: theme.colors.text }]}>{label}</Text>
    {detail ? <Text style={[styles.detail, { color: theme.colors.textSecondary }]}>{detail}</Text> : null}
  </View>;
}

export function SwitchRow({ label, detail, value, onChange, testID, disabled }: {
  label: string; detail?: string; value: boolean; onChange: (value: boolean) => void; testID: string; disabled?: boolean;
}) {
  const theme = useTheme();
  return <View style={styles.row}>
    <RowCopy label={label} detail={detail} />
    <Switch disabled={disabled} testID={testID} accessibilityLabel={label} value={value} onValueChange={onChange} />
  </View>;
}

export interface SegmentChoice<T extends string> { value: T; label: string; testID: string }

/** A labelled single-choice control. `wrap` lays long lists out as chips. */
export function SegmentRow<T extends string>({ label, detail, value, choices, onChange, disabled, wrap }: {
  label: string; detail?: string; value: T; choices: Array<SegmentChoice<T>>; onChange: (value: T) => void;
  disabled?: boolean; wrap?: boolean;
}) {
  const theme = useTheme();
  return <View style={styles.stack}>
    <RowCopy label={label} detail={detail} />
    <View accessibilityRole="radiogroup" accessibilityLabel={label}
      style={[wrap ? styles.chips : styles.segment, !wrap && { backgroundColor: theme.colors.surfaceMuted }]}>
      {choices.map(choice => {
        const selected = choice.value === value;
        return <Pressable key={choice.value} accessibilityRole="radio" testID={choice.testID} disabled={disabled}
          accessibilityState={{ checked: selected, selected, disabled }} aria-checked={selected}
          onPress={() => onChange(choice.value)}
          style={[wrap ? [styles.chip, { borderColor: selected ? theme.colors.accent : theme.colors.divider }] : styles.choice,
            selected && { backgroundColor: wrap ? theme.colors.accentMuted : theme.colors.surfaceElevated }]}>
          <Text numberOfLines={2} style={[styles.choiceText, { color: theme.colors.text, fontWeight: selected ? '600' : '400' }]}>
            {choice.label}
          </Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

export function LinkRow({ label, detail, onPress, testID, icon = 'open-outline' }: {
  label: string; detail?: string; onPress: () => void; testID: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
}) {
  const theme = useTheme();
  return <Pressable accessibilityRole="link" accessibilityLabel={label} accessibilityHint={detail} testID={testID} onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.colors.surfaceMuted }]}>
    <RowCopy label={label} detail={detail} />
    <Ionicons name={icon} size={18} color={theme.colors.accent} />
  </Pressable>;
}

export function InfoRow({ label, value, testID }: { label: string; value: string; testID: string }) {
  const theme = useTheme();
  return <View style={styles.row}>
    <RowCopy label={label} />
    <Text testID={testID} selectable style={[styles.detail, { color: theme.colors.textSecondary, marginTop: 0 }]}>{value}</Text>
  </View>;
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.lg },
  sectionTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: spacing.sm, marginLeft: spacing.xs },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 52 },
  stack: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  copy: { flex: 1 },
  label: { fontSize: 16, fontWeight: '500' },
  detail: { fontSize: 13, marginTop: 3 },
  segment: { flexDirection: 'row', padding: 3, borderRadius: radius.md },
  choice: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 38, borderRadius: radius.sm, paddingHorizontal: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { minHeight: 36, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center' },
  choiceText: { textAlign: 'center', fontSize: 14 },
});
