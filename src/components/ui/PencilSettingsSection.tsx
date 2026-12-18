import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { t } from '../../i18n';
import {
  PENCIL_ACTIONS,
  actionForSystemPreference,
  type PencilAction,
  type PencilGesture,
} from '../../pencil/pencilActions';
import {
  getPreferredPencilActions,
  pencilInteractionAvailable,
  type PencilPreferredActions,
} from '../../pencil/pencilInteraction';
import { setPencilAction, usePencilSettings } from '../../pencil/pencilPreferences';

/** Apple Pencil double-tap and squeeze choices. Rendered only on iPad. */
export function PencilSettingsSection() {
  const theme = useTheme();
  const settings = usePencilSettings();
  const [system, setSystem] = useState<PencilPreferredActions | null>(null);
  const [open, setOpen] = useState<PencilGesture | null>(null);

  useEffect(() => {
    let active = true;
    getPreferredPencilActions()
      .then((value) => { if (active) setSystem(value); })
      .catch((error: unknown) => { if (__DEV__) console.warn('[Pencil] preferred actions unavailable', error); });
    return () => { active = false; };
  }, []);

  if (Platform.OS !== 'ios' || !Platform.isPad || !pencilInteractionAvailable) return null;

  const label = (gesture: PencilGesture, action: PencilAction) => {
    if (action !== 'system') return t.pencil.actions[action];
    const preferred = system?.[gesture];
    return preferred ? t.pencil.systemChoice(t.pencil.actions[actionForSystemPreference(preferred)]) : t.pencil.actions.system;
  };

  const gestures: Array<{ gesture: PencilGesture; title: string; detail?: string }> = [
    { gesture: 'tap', title: t.pencil.doubleTap },
    { gesture: 'squeeze', title: t.pencil.squeeze, detail: t.pencil.squeezeDetail },
  ];

  return (
    <View style={[styles.section, { borderTopColor: theme.colors.divider }]}>
      <Text style={[styles.heading, { color: theme.colors.text }]}>{t.pencil.title}</Text>
      <Text style={[styles.caption, { color: theme.colors.textSecondary }]}>{t.pencil.detail}</Text>
      {gestures.map(({ gesture, title, detail }) => {
        const expanded = open === gesture;
        return (
          <View key={gesture} style={styles.group}>
            <Pressable
              testID={`pencil-${gesture}-row`}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={title}
              accessibilityValue={{ text: label(gesture, settings[gesture]) }}
              onPress={() => setOpen(expanded ? null : gesture)}
              style={[styles.row, { backgroundColor: theme.colors.surfaceMuted }]}
            >
              <View style={styles.copy}>
                <Text style={[styles.rowTitle, { color: theme.colors.text }]}>{title}</Text>
                {detail ? <Text style={[styles.caption, { color: theme.colors.textSecondary }]}>{detail}</Text> : null}
              </View>
              <Text numberOfLines={2} style={[styles.value, { color: theme.colors.textSecondary }]}>
                {label(gesture, settings[gesture])}
              </Text>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={theme.colors.textSecondary} />
            </Pressable>
            {expanded ? PENCIL_ACTIONS.map((action) => {
              const checked = settings[gesture] === action;
              return (
                <Pressable
                  key={action}
                  testID={`pencil-${gesture}-${action}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  onPress={() => {
                    setPencilAction(gesture, action);
                    setOpen(null);
                  }}
                  style={styles.option}
                >
                  <Text style={[styles.optionLabel, { color: theme.colors.text, fontWeight: checked ? '600' : '400' }]}>
                    {label(gesture, action)}
                  </Text>
                  {checked ? <Ionicons name="checkmark" size={18} color={theme.colors.accent} /> : null}
                </Pressable>
              );
            }) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: spacing.lg, paddingTop: spacing.lg },
  heading: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 13, marginTop: 4 },
  group: { marginTop: spacing.sm },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48,
    borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
  },
  copy: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '500' },
  value: { flexShrink: 1, maxWidth: '55%', fontSize: 14, textAlign: 'right' },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: spacing.md },
  optionLabel: { flex: 1, fontSize: 15 },
});
