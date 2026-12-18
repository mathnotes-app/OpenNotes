import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { inkDisplayColor, resolveInkDisplayAppearance } from '@mathnotes/mobile-ink';
import { Sheet } from '../ui/Sheet';
import { PresetSwatch } from './PresetStrip';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { TOOL_BY_TYPE } from '../../utils/toolPalette';
import { PEN_PRESET_LIMIT, type PenPreset } from '../../toolbar/penPresets';
import { t } from '../../i18n';

export type SaveAvailability =
  | { kind: 'available' }
  | { kind: 'full' }
  | { kind: 'unsupportedTool' }
  | { kind: 'duplicate'; name: string };

function saveNoteFor(availability: SaveAvailability): string | null {
  switch (availability.kind) {
    case 'available':
      return null;
    case 'full':
      return t.penPresets.full(PEN_PRESET_LIMIT);
    case 'unsupportedTool':
      return t.penPresets.unsupported;
    case 'duplicate':
      return t.penPresets.duplicate(availability.name);
  }
}

export interface PresetMenuProps {
  visible: boolean;
  presets: readonly PenPreset[];
  activeId: string | null;
  saveAvailability: SaveAvailability;
  onSave: () => void;
  onSelect: (preset: PenPreset) => void;
  onMove: (preset: PenPreset, delta: -1 | 1) => void;
  onRename: (preset: PenPreset) => void;
  onDelete: (preset: PenPreset) => void;
  onClose: () => void;
  onDismiss?: () => void;
}

export function PresetMenu({
  visible, presets, activeId, saveAvailability, onSave, onSelect, onMove, onRename, onDelete, onClose, onDismiss,
}: PresetMenuProps) {
  const theme = useTheme();
  const appearance = resolveInkDisplayAppearance(theme.isDark ? 'dark' : 'light');
  const canSave = saveAvailability.kind === 'available';
  const saveNote = saveNoteFor(saveAvailability);
  return (
    <Sheet visible={visible} onClose={onClose} onDismiss={onDismiss}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: theme.colors.text }]}>{t.penPresets.title}</Text>
          <Text style={[typography.footnote, { color: theme.colors.textSecondary }]}>
            {t.penPresets.count(presets.length, PEN_PRESET_LIMIT)}
          </Text>
        </View>
        <Pressable testID="preset-menu-done" accessibilityRole="button" hitSlop={8} onPress={onClose}>
          <Text style={[styles.done, { color: theme.colors.accent }]}>{t.preferences.done}</Text>
        </Pressable>
      </View>
      <Pressable
        testID="preset-save"
        disabled={!canSave}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave }}
        onPress={onSave}
        style={({ pressed }) => [
          styles.save,
          { backgroundColor: theme.colors.accent, opacity: !canSave ? 0.4 : pressed ? 0.8 : 1 },
        ]}
      >
        <Ionicons name="add" size={20} color="#FFFFFF" />
        <Text style={styles.saveLabel}>{t.penPresets.saveCurrent}</Text>
      </Pressable>
      {saveNote ? (
        <Text testID="preset-save-note" style={[typography.footnote, styles.note, { color: theme.colors.textSecondary }]}>
          {saveNote}
        </Text>
      ) : null}
      <ScrollView style={styles.list} bounces={false}>
        {presets.length === 0 ? (
          <Text style={[typography.body, styles.note, { color: theme.colors.textSecondary }]}>{t.penPresets.empty}</Text>
        ) : (
          presets.map((preset, index) => (
            <View key={preset.id} style={[styles.row, { borderTopColor: theme.colors.divider }]}>
              <Pressable
                testID={`preset-menu-${preset.id}`}
                accessibilityRole="button"
                accessibilityLabel={t.penPresets.use(preset.name)}
                accessibilityHint={t.penPresets.describe(TOOL_BY_TYPE[preset.toolType].label, preset.width)}
                accessibilityState={{ selected: preset.id === activeId }}
                onPress={() => onSelect(preset)}
                style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.7 }]}
              >
                <PresetSwatch preset={preset} color={inkDisplayColor(preset.color, appearance)} size={26} ring={theme.colors.toolbarBorder} />
                <View style={styles.rowCopy}>
                  <Text numberOfLines={1} style={[typography.body, { color: theme.colors.text, fontWeight: preset.id === activeId ? '600' : '400' }]}>
                    {preset.name}
                  </Text>
                  <Text numberOfLines={1} style={[typography.footnote, { color: theme.colors.textSecondary }]}>
                    {t.penPresets.describe(TOOL_BY_TYPE[preset.toolType].label, preset.width)}
                  </Text>
                </View>
              </Pressable>
              <RowIcon icon="chevron-up" label={t.penPresets.moveEarlier} disabled={index === 0} onPress={() => onMove(preset, -1)} />
              <RowIcon icon="chevron-down" label={t.penPresets.moveLater} disabled={index === presets.length - 1} onPress={() => onMove(preset, 1)} />
              <RowIcon icon="pencil-outline" label={t.penPresets.rename} onPress={() => onRename(preset)} />
              <RowIcon icon="trash-outline" label={t.penPresets.delete} destructive onPress={() => onDelete(preset)} />
            </View>
          ))
        )}
      </ScrollView>
      {presets.length > 0 ? (
        <Text style={[typography.footnote, styles.note, { color: theme.colors.textSecondary }]}>{t.penPresets.hint}</Text>
      ) : null}
    </Sheet>
  );
}

function RowIcon({ icon, label, disabled = false, destructive = false, onPress }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; disabled?: boolean; destructive?: boolean; onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.icon, { opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={destructive ? theme.colors.destructive : theme.colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  done: { fontSize: 17, fontWeight: '600' },
  title: { fontSize: 22, fontWeight: '600' },
  save: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    minHeight: 44, borderRadius: radius.md, paddingHorizontal: spacing.md,
  },
  saveLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  note: { marginTop: spacing.sm },
  list: { maxHeight: 360, marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  rowCopy: { flex: 1 },
  icon: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
});
