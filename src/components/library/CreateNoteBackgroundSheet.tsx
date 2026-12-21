import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Sheet } from '../ui/Sheet';
import { LineSpacingSlider } from '../ui/LineSpacingSlider';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { t } from '../../i18n';
import type { BackgroundType, LineSpacing } from '../../types/note';
import { customLineSpacing, lineCount } from '../../utils/paperSpacing';
import { usePreferences } from '../../hooks/Preferences';
import { PAPER_CHOICES, paperChoiceKey, parsePaperChoice, type PaperPreset } from '../../utils/defaultPaper';
import { paperName } from '../../utils/paperName';
import { PAPER_SIZE_KINDS, type PaperSizeKind } from '../../utils/pageSize';

const PICKER_CHOICES: Array<{ type: BackgroundType; lineSpacing: PaperPreset }> = [
  ...PAPER_CHOICES.map(parsePaperChoice),
  { type: 'pdf', lineSpacing: 'standard' },
];

export interface CreateNoteBackgroundSheetProps {
  visible: boolean;
  onPick: (type: BackgroundType, title: string, lineSpacing: LineSpacing, pageSize: PaperSizeKind) => void;
  onClose: () => void;
}

export function CreateNoteBackgroundSheet({
  visible,
  onPick,
  onClose,
}: CreateNoteBackgroundSheetProps) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const pendingPdf = React.useRef<(() => void) | null>(null);
  const [title, setTitle] = useState('');
  const [customCount, setCustomCount] = useState(24);
  const { defaultPaper, newNotePageSize, setNewNotePageSize } = usePreferences();
  const [pageSize, setPageSize] = useState<PaperSizeKind>(newNotePageSize);
  const defaultKey = defaultPaper === 'ask' ? null : defaultPaper;
  const defaultIndex = PICKER_CHOICES.findIndex(choice => paperChoiceKey(choice.type, choice.lineSpacing) === defaultKey);
  const choices = defaultIndex > 0
    ? [PICKER_CHOICES[defaultIndex], ...PICKER_CHOICES.filter((_, index) => index !== defaultIndex)]
    : PICKER_CHOICES;
  const cellWidth = Math.max(
    104,
    Math.min(148, Math.floor((width - spacing.lg * 2 - spacing.sm * 2) / 3)),
  );

  // Seed the sheet only when it opens; the remembered size is read through a
  // ref so saving it on create never resets a sheet that is still open.
  const rememberedSize = React.useRef(newNotePageSize);
  rememberedSize.current = newNotePageSize;
  useEffect(() => {
    if (visible) { setTitle(''); setCustomCount(24); setPageSize(rememberedSize.current); }
  }, [visible]);

  // The size used for a new note is remembered for the next one, as GoodNotes
  // remembers the last template. Imported PDFs keep their own page sizes.
  const pick = (type: BackgroundType, lineSpacing: LineSpacing) => {
    if (type !== 'pdf' && pageSize !== newNotePageSize) setNewNotePageSize(pageSize);
    onPick(type, title, lineSpacing, pageSize);
  };

  return (
    <Sheet visible={visible} onClose={onClose} onDismiss={() => {
      const pick = pendingPdf.current;
      pendingPdf.current = null;
      pick?.();
    }}>
      <ScrollView bounces={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: height * 0.72 }}>
      <View style={styles.content}>
        <Text style={[typography.title, styles.title, { color: theme.colors.text }]}>
          {t.library.newNoteSheetTitle}
        </Text>
        <TextInput
          testID="new-note-title"
          value={title}
          onChangeText={setTitle}
          placeholder={t.library.titlePlaceholder}
          placeholderTextColor={theme.colors.textTertiary}
          returnKeyType={defaultKey ? 'go' : 'done'}
          onSubmitEditing={() => {
            if (!defaultKey) return;
            const paper = parsePaperChoice(defaultKey);
            pick(paper.type, paper.lineSpacing);
          }}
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
        <PageSizePicker value={pageSize} onChange={setPageSize} />
      </View>
      <View style={styles.grid}>
        {choices.map(({ type, lineSpacing }, index) => {
          const isDefault = defaultIndex >= 0 && index === 0;
          return (
          <Pressable
            key={`${type}-${lineSpacing}`}
            accessibilityRole="button"
            accessibilityLabel={`${paperName(type, lineSpacing)}${isDefault ? `, ${t.settings.defaultBadge}` : ''}`}
            testID={`paper-${type}-${lineSpacing}`}
            onPress={() => {
              if (type === 'pdf' && Platform.OS === 'ios') {
                pendingPdf.current = () => pick(type, lineSpacing);
                onClose();
              } else {
                pick(type, lineSpacing);
              }
            }}
            style={({ pressed }) => [
              styles.cell,
              { width: cellWidth },
              {
                backgroundColor: pressed
                  ? theme.colors.accentMuted
                  : theme.colors.surface,
                borderColor: pressed || isDefault ? theme.colors.accent : theme.colors.divider,
              },
            ]}
          >
            <BackgroundThumbnail type={type} lineSpacing={lineSpacing} />
            {isDefault ? (
              <Text style={[typography.caption, styles.defaultBadge, { color: theme.colors.accent }]} numberOfLines={1}>
                {t.settings.defaultBadge}
              </Text>
            ) : null}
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
          );
        })}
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
          onPress={() => pick('lined', customLineSpacing(customCount))}
          style={[styles.customButton, {backgroundColor: theme.colors.accent}]}>
          <Text style={styles.customButtonText}>{t.library.createCustomLined}</Text>
        </Pressable>
      </View>
      </ScrollView>
    </Sheet>
  );
}

function PageSizePicker({ value, onChange }: { value: PaperSizeKind; onChange: (value: PaperSizeKind) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.sizeBlock}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t.paper.pageSize}
        style={[styles.sizeRow, { backgroundColor: theme.colors.surfaceMuted }]}>
        {PAPER_SIZE_KINDS.map(kind => {
          const selected = kind === value;
          return (
            <Pressable key={kind} testID={`new-note-page-size-${kind}`} accessibilityRole="radio"
              accessibilityState={{ selected }} accessibilityLabel={t.paper.sizeName[kind]}
              accessibilityHint={t.paper.sizeDetail[kind]}
              onPress={() => onChange(kind)}
              style={[styles.sizeOption, selected && { backgroundColor: theme.colors.surface, borderColor: theme.colors.accent }]}>
              <Text style={[typography.subhead, styles.sizeLabel, { color: selected ? theme.colors.accent : theme.colors.text }]}
                numberOfLines={1}>{t.paper.sizeName[kind]}</Text>
              <Text style={[typography.caption, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                {t.paper.sizeDetail[kind]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[typography.caption, styles.sizeNote, { color: theme.colors.textSecondary }]}>
        {t.paper.pdfKeepsSize}
      </Text>
    </View>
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
  sizeBlock: { marginBottom: spacing.md },
  sizeRow: { flexDirection: 'row', borderRadius: radius.md, padding: 3, gap: 3 },
  sizeOption: {
    flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent',
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs, paddingVertical: spacing.xs,
  },
  sizeLabel: { fontWeight: '600' },
  sizeNote: { marginTop: spacing.xs, textAlign: 'center' },
  custom: {width: '100%', maxWidth: 460, alignSelf: 'center', marginTop: spacing.lg},
  customRow: {flexDirection: 'row', alignItems: 'center', gap: spacing.md},
  customSlider: {flex: 1},
  customButton: {marginTop: spacing.sm, minHeight: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm},
  customButtonText: {color: '#fff', fontSize: 15, fontWeight: '600', textAlign: 'center'},
  defaultBadge: { position: 'absolute', top: spacing.xs, right: spacing.sm, fontWeight: '600' },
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
