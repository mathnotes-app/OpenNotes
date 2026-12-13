import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from '../ui/Sheet';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { COVER_PRESETS } from '../../utils/coverPresets';
import type { NoteMetadata } from '../../types/note';
import { PresetCover } from './PresetCover';

export interface CoverPickerSheetProps {
  /** The note whose cover is being chosen; null hides the sheet. */
  note: NoteMetadata | null;
  /** A built-in cover id, or null for the page preview. */
  onPickPreset: (presetId: string | null) => void;
  onChoosePhoto: () => void;
  onClose: () => void;
  onDismiss?: () => void;
}

const TILE_WIDTH = 64;

export function CoverPickerSheet({ note, onPickPreset, onChoosePhoto, onClose, onDismiss }: CoverPickerSheetProps) {
  const theme = useTheme();
  const selected = note && !note.customCoverUri ? note.coverPreset ?? null : undefined;
  const tileStyle = (active: boolean) => [styles.tile, {
    borderColor: active ? theme.colors.accent : theme.colors.divider,
    borderWidth: active ? 2.5 : StyleSheet.hairlineWidth,
  }];
  return (
    <Sheet visible={note !== null} onClose={onClose} onDismiss={onDismiss}>
      <Text style={[typography.headline, { color: theme.colors.text, marginBottom: spacing.md }]}>
        {t.preferences.chooseCover}
      </Text>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
        <View style={styles.cell}>
          <Pressable accessibilityRole="button" accessibilityLabel={t.preferences.coverPagePreview}
            accessibilityState={{ selected: selected === null }} testID="cover-option-none"
            onPress={() => onPickPreset(null)} style={[tileStyle(selected === null), { backgroundColor: '#FFFFFF' }]}>
            <Ionicons name="document-text-outline" size={22} color="#8E8E93" />
          </Pressable>
        </View>
        {COVER_PRESETS.map((preset, index) => (
          <View key={preset.id} style={styles.cell}>
            <Pressable accessibilityRole="button" accessibilityLabel={t.preferences.coverOptionA11y(index + 1)}
              accessibilityState={{ selected: selected === preset.id }} testID={`cover-option-${preset.id}`}
              onPress={() => onPickPreset(preset.id)} style={tileStyle(selected === preset.id)}>
              <PresetCover preset={preset} />
              {selected === preset.id ? (
                <View style={[styles.check, { backgroundColor: theme.colors.accent }]}>
                  <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                </View>
              ) : null}
            </Pressable>
          </View>
        ))}
      </ScrollView>
      <Pressable accessibilityRole="button" testID="cover-from-photos" onPress={onChoosePhoto}
        style={({ pressed }) => [styles.photos, { backgroundColor: pressed ? theme.colors.surfaceMuted : theme.colors.surface }]}>
        <Ionicons name="images-outline" size={20} color={theme.colors.accent} />
        <Text style={[typography.body, { color: theme.colors.accent, fontWeight: '500' }]}>{t.preferences.coverFromPhotos}</Text>
      </Pressable>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 320 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingBottom: spacing.md },
  cell: { alignItems: 'center', gap: 4, width: TILE_WIDTH },
  tile: {
    alignItems: 'center',
    aspectRatio: 0.73,
    borderRadius: radius.sm,
    justifyContent: 'center',
    overflow: 'hidden',
    width: TILE_WIDTH,
  },
  check: {
    alignItems: 'center',
    borderRadius: 10,
    height: 20,
    justifyContent: 'center',
    position: 'absolute',
    right: 4,
    top: 4,
    width: 20,
  },
  photos: {
    alignItems: 'center',
    borderRadius: radius.md,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'center',
    paddingVertical: spacing.md,
  },
});
