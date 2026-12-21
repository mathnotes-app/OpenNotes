import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { inkDisplayColor, resolveInkDisplayAppearance } from '@mathnotes/mobile-ink';
import { ToolIcon } from './ToolButton';
import { useTheme } from '../../hooks/useTheme';
import { toolbarButtonStyles, toolbarIconSize } from './toolbarButtonStyles';
import { TOOL_BY_TYPE, WIDTH_RANGE } from '../../utils/toolPalette';
import { PEN_PRESET_LIMIT, type PenPreset } from '../../toolbar/penPresets';
import { t } from '../../i18n';

export interface PresetStripProps {
  presets: readonly PenPreset[];
  /** How many preset buttons fit in the toolbar; the rest stay in the menu. */
  slots: number;
  activeId: string | null;
  compact: boolean;
  onSelect: (preset: PenPreset) => void;
  onLongPress: (preset: PenPreset) => void;
  onOpenMenu: () => void;
}

export function PresetStrip({ presets, slots, activeId, compact, onSelect, onLongPress, onOpenMenu }: PresetStripProps) {
  const theme = useTheme();
  const visible = presets.slice(0, slots);
  const hidden = presets.length - visible.length;
  return (
    <>
      {visible.map((preset) => (
        <PresetChip
          key={preset.id}
          preset={preset}
          active={preset.id === activeId}
          compact={compact}
          onPress={() => {
            void Haptics.selectionAsync();
            onSelect(preset);
          }}
          onLongPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onLongPress(preset);
          }}
        />
      ))}
      <Pressable
        testID="toolbar-presets"
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={t.penPresets.open}
        accessibilityValue={{ text: t.penPresets.count(presets.length, PEN_PRESET_LIMIT) }}
        onPress={() => {
          void Haptics.selectionAsync();
          onOpenMenu();
        }}
        style={({ pressed }) => [
          toolbarButtonStyles.button,
          compact && toolbarButtonStyles.compact,
          { backgroundColor: pressed ? theme.colors.surfaceMuted : 'transparent' },
        ]}
      >
        <Ionicons name={presets.length ? 'bookmarks-outline' : 'bookmark-outline'} size={toolbarIconSize(compact)} color={theme.colors.text} />
        {hidden > 0 ? (
          <View style={[styles.badge, { backgroundColor: theme.colors.accent }]}>
            <Text style={styles.badgeText}>+{hidden}</Text>
          </View>
        ) : null}
      </Pressable>
    </>
  );
}

function PresetChip({
  preset,
  active,
  compact,
  onPress,
  onLongPress,
}: {
  preset: PenPreset;
  active: boolean;
  compact: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  const descriptor = TOOL_BY_TYPE[preset.toolType];
  const color = inkDisplayColor(preset.color, resolveInkDisplayAppearance(theme.isDark ? 'dark' : 'light'));
  return (
    <Pressable
      testID={`preset-${preset.id}`}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={t.penPresets.use(preset.name)}
      accessibilityHint={presetDescription(preset)}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        toolbarButtonStyles.button,
        compact && toolbarButtonStyles.compact,
        {
          backgroundColor: active ? theme.colors.accentMuted : pressed ? theme.colors.surfaceMuted : 'transparent',
        },
      ]}
    >
      <PresetSwatch preset={preset} color={color} size={compact ? 18 : 22} ring={theme.colors.toolbarBorder} />
      <View style={styles.toolBadge}>
        <ToolIcon family={descriptor.iconFamily} name={descriptor.iconName} color={theme.colors.textSecondary} size={compact ? 9 : 11} />
      </View>
    </Pressable>
  );
}

/** "Highlighter, size 14, Chisel": the tool, width and, for a chisel highlighter or even pen, what sets it apart. */
export function presetDescription(preset: PenPreset): string {
  const base = t.penPresets.describe(TOOL_BY_TYPE[preset.toolType].label, preset.width);
  if (preset.tip === 'chisel') return `${base}, ${t.highlighterTip.chisel}`;
  return preset.evenWidth ? `${base}, ${t.penPressure.even}` : base;
}

/** Color dot whose diameter reflects the stroke width within the tool's range. */
export function PresetSwatch({ preset, color, size, ring }: { preset: PenPreset; color: string; size: number; ring: string }) {
  const [min, max] = WIDTH_RANGE[preset.toolType];
  const ratio = max > min ? Math.max(0, Math.min(1, (preset.width - min) / (max - min))) : 0.5;
  const diameter = Math.round(size * (0.4 + ratio * 0.6));
  return (
    <View style={[styles.swatchFrame, { width: size, height: size }]}>
      <View
        style={{
          width: diameter,
          height: diameter,
          borderRadius: preset.tip === 'chisel' ? 2 : diameter / 2,
          ...(preset.tip === 'chisel' ? { width: Math.max(4, Math.round(diameter * 0.45)), transform: [{ rotate: '20deg' }] } : {}),
          backgroundColor: color,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: ring,
          opacity: preset.toolType === 'highlighter' ? 0.75 : 1,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  swatchFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolBadge: {
    position: 'absolute',
    right: 1,
    bottom: 1,
  },
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 15,
    height: 13,
    borderRadius: 7,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
});
