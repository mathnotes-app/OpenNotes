import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { inkDisplayColor, resolveInkDisplayAppearance } from '@mathnotes/mobile-ink';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import type { PenPreset } from '../../toolbar/penPresets';
import { t } from '../../i18n';
import { PresetSwatch, presetDescription } from './PresetStrip';

export interface PopoverPresetRowProps {
  presets: readonly PenPreset[];
  activeId: string | null;
  onSelect: (preset: PenPreset) => void;
  /** Opens rename, reorder and delete for one preset. */
  onLongPress: (preset: PenPreset) => void;
  /** Saves the current tool settings as a new preset. */
  onSave: () => void;
}

const CHIP_SIZE = 36;

/**
 * Saved presets and a Save chip inside a pen tool's popover, where the pen is
 * set up. This is the only place presets appear on iPhone; on iPad they are
 * also on the toolbar once one exists.
 */
export function PopoverPresetRow({ presets, activeId, onSelect, onLongPress, onSave }: PopoverPresetRowProps) {
  const theme = useTheme();
  const appearance = resolveInkDisplayAppearance(theme.isDark ? 'dark' : 'light');
  return (
    <View style={styles.block}>
      <Text style={[typography.caption, { color: theme.colors.textSecondary }]}>{t.penPresets.title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.row}>
        {presets.map((preset) => {
          const active = preset.id === activeId;
          return (
            <Pressable
              key={preset.id}
              testID={`popover-preset-${preset.id}`}
              accessibilityRole="button"
              accessibilityLabel={t.penPresets.use(preset.name)}
              accessibilityHint={`${presetDescription(preset)}. ${t.penPresets.longPressHint}`}
              accessibilityState={{ selected: active }}
              accessibilityActions={[{ name: 'longpress', label: t.penPresets.manage }]}
              onAccessibilityAction={({ nativeEvent }) => {
                if (nativeEvent.actionName === 'longpress') onLongPress(preset);
              }}
              delayLongPress={350}
              onPress={() => {
                void Haptics.selectionAsync();
                onSelect(preset);
              }}
              onLongPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onLongPress(preset);
              }}
              style={({ pressed }) => [
                styles.chip,
                {
                  borderColor: active ? theme.colors.accent : theme.colors.divider,
                  backgroundColor: active ? theme.colors.accentMuted : pressed ? theme.colors.surfaceMuted : 'transparent',
                },
              ]}
            >
              <PresetSwatch preset={preset} color={inkDisplayColor(preset.color, appearance)} size={22} ring={theme.colors.toolbarBorder} />
            </Pressable>
          );
        })}
        <Pressable
          testID="popover-preset-save"
          accessibilityRole="button"
          accessibilityLabel={t.penPresets.saveCurrent}
          onPress={() => {
            void Haptics.selectionAsync();
            onSave();
          }}
          style={({ pressed }) => [
            styles.save,
            { borderColor: theme.colors.divider, backgroundColor: pressed ? theme.colors.surfaceMuted : 'transparent' },
          ]}
        >
          <Ionicons name="add" size={18} color={theme.colors.accent} />
          <Text style={[typography.callout, { color: theme.colors.accent, fontWeight: '600' }]}>{t.penPresets.save}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

/** Height the row adds to the popover, for its placement estimate. */
export const POPOVER_PRESET_ROW_HEIGHT = 70;

const styles = StyleSheet.create({
  block: { marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xs },
  chip: {
    width: CHIP_SIZE,
    height: CHIP_SIZE,
    borderRadius: CHIP_SIZE / 2,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  save: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: CHIP_SIZE,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
