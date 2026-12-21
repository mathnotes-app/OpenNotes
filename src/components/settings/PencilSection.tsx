import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { RowCopy, SettingsSection } from './SettingsRows';
import { spacing } from '../../theme/spacing';
import { t } from '../../i18n';
import {
  actionForSystemPreference,
  actionsForGesture,
  type PencilAction,
  type PencilGesture,
} from '../../pencil/pencilActions';
import {
  getPreferredPencilActions,
  pencilInteractionAvailable,
  stylusButtonAvailable,
  type PencilPreferredActions,
} from '../../pencil/pencilInteraction';
import { androidHasStylus } from '../../services/inputDevicesModule';
import { setPencilAction, usePencilSettings } from '../../pencil/pencilPreferences';

const showApplePencil = () => Platform.OS === 'ios' && Platform.isPad && pencilInteractionAvailable;
const showStylusButton = () => Platform.OS === 'android' && stylusButtonAvailable && androidHasStylus;

/**
 * Apple Pencil double-tap, squeeze and long-squeeze choices on iPad, and the
 * stylus side button on Android devices with a stylus.
 */
export function PencilSection() {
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

  const apple = showApplePencil();
  if (!apple && !showStylusButton()) return null;

  const label = (gesture: PencilGesture, action: PencilAction) => {
    if (action !== 'system') return t.pencil.actions[action];
    const preferred = gesture === 'tap' ? system?.tap : system?.squeeze;
    return preferred ? t.pencil.systemChoice(t.pencil.actions[actionForSystemPreference(preferred)]) : t.pencil.actions.system;
  };

  const gestures: Array<{ gesture: PencilGesture; title: string; detail?: string }> = apple ? [
    { gesture: 'tap', title: t.pencil.doubleTap },
    { gesture: 'squeeze', title: t.pencil.squeeze, detail: t.pencil.squeezeDetail },
    { gesture: 'longSqueeze', title: t.pencilGestures.longSqueeze, detail: t.pencilGestures.longSqueezeDetail },
  ] : [
    { gesture: 'stylusButton', title: t.pencilGestures.stylusButton, detail: t.pencilGestures.stylusButtonDetail },
  ];

  return (
    <SettingsSection title={apple ? t.pencil.title : t.pencilGestures.stylusTitle} testID="settings-section-pencil">
      <Text style={[styles.intro, { color: theme.colors.textSecondary }]}>{apple ? t.pencil.detail : t.pencilGestures.stylusIntro}</Text>
      {gestures.map(({ gesture, title, detail }) => {
        const expanded = open === gesture;
        return (
          <View key={gesture}>
            <Pressable
              testID={`pencil-${gesture}-row`}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={title}
              accessibilityValue={{ text: label(gesture, settings[gesture]) }}
              onPress={() => setOpen(expanded ? null : gesture)}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.colors.surfaceMuted }]}
            >
              <RowCopy label={title} detail={detail} />
              <Text numberOfLines={2} style={[styles.value, { color: theme.colors.textSecondary }]}>
                {label(gesture, settings[gesture])}
              </Text>
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={theme.colors.textSecondary} />
            </Pressable>
            {expanded ? actionsForGesture(gesture).map((action) => {
              const checked = settings[gesture] === action;
              return (
                <Pressable
                  key={action}
                  testID={`pencil-${gesture}-${action}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  accessibilityLabel={label(gesture, action)}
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
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 13, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  value: { flexShrink: 1, maxWidth: '55%', fontSize: 14, textAlign: 'right' },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingLeft: spacing.xl, paddingRight: spacing.lg },
  optionLabel: { flex: 1, fontSize: 15 },
});
