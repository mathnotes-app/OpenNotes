import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from '../ui/Sheet';
import { LineSpacingSlider } from '../ui/LineSpacingSlider';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { BACKGROUND_TYPES } from '../../types/note';
import { t } from '../../i18n';
import type { BackgroundType, LineSpacing } from '../../types/note';
import { customLineSpacing, lineCount } from '../../utils/paperSpacing';

type PresetSpacing = Exclude<LineSpacing, `custom-${number}`>;
const PAPER_CHOICES = BACKGROUND_TYPES.flatMap<{ type: BackgroundType; lineSpacing: PresetSpacing }>((type) =>
  type === 'lined'
    ? (['standard', 'narrow', 'compact'] as const).map(lineSpacing => ({ type, lineSpacing }))
    : [{ type, lineSpacing: 'standard' }]);

export interface CreateNoteBackgroundSheetProps {
  visible: boolean;
  onPick: (type: BackgroundType, title: string, lineSpacing: LineSpacing) => void;
  /** Import PDFs or images exported from other note apps. */
  onImport?: () => void;
  onClose: () => void;
}

export function CreateNoteBackgroundSheet({
  visible,
  onPick,
  onImport,
  onClose,
}: CreateNoteBackgroundSheetProps) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const [title, setTitle] = useState('');
  const [customCount, setCustomCount] = useState(24);
  const cellWidth = Math.max(
    104,
    Math.min(148, Math.floor((width - spacing.lg * 2 - spacing.sm * 2) / 3)),
  );

  useEffect(() => {
    if (visible) { setTitle(''); setCustomCount(24); }
  }, [visible]);

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: height * 0.72 }}>
      <View style={styles.content}>
        <Text style={[typography.title, styles.title, { color: theme.colors.text }]}>
          {t.library.newNoteSheetTitle}
        </Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder={t.library.titlePlaceholder}
          placeholderTextColor={theme.colors.textTertiary}
          returnKeyType="done"
          style={[
            typography.body,
            styles.input,
            {
              color: theme.colors.text,
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: theme.colors.divider,
            },
          ]}
        />
      </View>
      <View style={styles.grid}>
        {PAPER_CHOICES.map(({ type, lineSpacing }) => (
          <Pressable
            key={`${type}-${lineSpacing}`}
            accessibilityRole="button"
            accessibilityLabel={type === 'lined' ? `${t.library.backgrounds.lined}, ${t.library.lineSpacing[lineSpacing]}` : t.library.backgrounds[type]}
            testID={`paper-${type}-${lineSpacing}`}
            onPress={() => onPick(type, title, lineSpacing)}
            style={({ pressed }) => [
              styles.cell,
              { width: cellWidth },
              {
                backgroundColor: pressed
                  ? theme.colors.accentMuted
                  : theme.colors.surface,
                borderColor: pressed ? theme.colors.accent : theme.colors.divider,
              },
            ]}
          >
            <BackgroundThumbnail type={type} lineSpacing={lineSpacing} />
            <Text
              style={[
                typography.callout,
                styles.label,
                { color: theme.colors.text },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {type === 'lined' && lineSpacing !== 'standard'
                ? t.library.lineSpacing[lineSpacing]
                : t.library.backgrounds[type]}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.custom}>
        <View style={styles.customRow}>
          <BackgroundThumbnail type="lined" lineSpacing={customLineSpacing(customCount)} />
          <View style={styles.customSlider}>
            <LineSpacingSlider value={customCount} onPreview={setCustomCount} onCommit={setCustomCount}
              label={t.library.customSpacing} unit={t.library.linesPerPage}
              color={theme.colors.text} muted={theme.colors.textSecondary} accent={theme.colors.accent} />
          </View>
        </View>
        <Pressable accessibilityRole="button" testID="paper-lined-custom-create"
          onPress={() => onPick('lined', title, customLineSpacing(customCount))}
          style={[styles.customButton, {backgroundColor: theme.colors.accent}]}>
          <Text style={styles.customButtonText}>{t.library.createCustomLined}</Text>
        </Pressable>
      </View>
      {onImport ? (
        <Pressable accessibilityRole="button" testID="import-from-apps" onPress={onImport}
          style={({ pressed }) => [styles.importRow, { borderColor: theme.colors.divider,
            backgroundColor: pressed ? theme.colors.accentMuted : theme.colors.surface }]}>
          <Ionicons name="download-outline" size={22} color={theme.colors.accent} />
          <View style={styles.importCopy}>
            <Text style={[typography.callout, { color: theme.colors.text, fontWeight: '600' }]}>{t.library.importFromApps}</Text>
            <Text style={[typography.caption, { color: theme.colors.textSecondary }]}>{t.library.importFromAppsDetail}</Text>
          </View>
        </Pressable>
      ) : null}
      </ScrollView>
    </Sheet>
  );
}

function BackgroundThumbnail({ type, lineSpacing }: { type: BackgroundType; lineSpacing: LineSpacing }) {
  if (type === 'pdf') {
    return (
      <View style={styles.pdfLogo}>
        <View style={styles.pdfFold} />
        <View style={styles.pdfBand}>
          <Text style={styles.pdfText}>PDF</Text>
        </View>
      </View>
    );
  }

  const custom = type === 'lined' && lineSpacing.startsWith('custom-');
  const previewCount = custom ? Math.max(5, Math.round(lineCount(lineSpacing) * 0.42)) : 0;
  return (
    <View style={[styles.paperPreview, custom ? {paddingTop: 5, gap: 74 / previewCount - 0.5} : type === 'lined' && lineSpacing !== 'standard'
      ? { gap: lineSpacing === 'narrow' ? 4.5 : 2.5 } : null]}>
      {type === 'plain' ? null : Array.from({ length: custom ? previewCount : type === 'dotted' ? 6 : type === 'lined' && lineSpacing === 'compact' ? 15 : type === 'lined' && lineSpacing === 'narrow' ? 11 : 7 }, (_, index) => (
        <View
          key={index}
          style={[
            type === 'dotted' ? styles.dotRow : styles.paperLine,
          ]}
        />
      ))}
      {type === 'grid' || type === 'graph' ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {Array.from({ length: 5 }, (_, index) => (
            <View
              key={index}
              style={[
                styles.paperLineVertical,
                { left: `${(index + 1) * 16}%` },
              ]}
            />
          ))}
          {type === 'graph' ? (
            <>
              <View style={styles.graphAxisX} />
              <View style={styles.graphAxisY} />
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  importRow: {
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
    maxWidth: 520,
    padding: spacing.md,
    width: '100%',
  },
  importCopy: { flex: 1, gap: 2 },
  content: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  title: {
    marginBottom: spacing.sm,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    maxWidth: 460,
    alignSelf: 'center',
  },
  custom: {width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: spacing.lg},
  customRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.md},
  customSlider: {flex: 1},
  customButton: {marginTop: spacing.sm, minHeight: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm},
  customButtonText: {color: '#fff', fontSize: 15, fontWeight: '600', textAlign: 'center'},
  cell: {
    height: 122,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  paperPreview: {
    width: 66,
    height: 86,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(60, 60, 67, 0.16)',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingTop: 14,
    gap: 7,
  },
  paperLine: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
    backgroundColor: 'rgba(10, 132, 255, 0.42)',
  },
  paperLineVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(10, 132, 255, 0.26)',
  },
  dotRow: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(10, 132, 255, 0.48)',
    alignSelf: 'center',
  },
  graphAxisX: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 59, 48, 0.45)',
  },
  graphAxisY: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '50%',
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 59, 48, 0.45)',
  },
  pdfLogo: {
    width: 66,
    height: 86,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 59, 48, 0.28)',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  pdfFold: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 15,
    height: 15,
    borderLeftWidth: 15,
    borderBottomWidth: 15,
    borderLeftColor: 'rgba(255, 59, 48, 0.14)',
    borderBottomColor: 'transparent',
  },
  pdfBand: {
    backgroundColor: '#FF3B30',
    paddingVertical: 4,
    alignItems: 'center',
  },
  pdfText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0,
  },
  label: {
    marginTop: spacing.xs,
    fontWeight: '600',
    textAlign: 'center',
  },
});
