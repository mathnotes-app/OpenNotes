import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { t } from '../i18n';
import { spacing } from '../theme/spacing';
import type { GridSpacing, LineSpacing } from '../types/note';
import { PAPER_SIZE_KINDS, type PaperSizeKind } from '../utils/pageSize';
import { GRID_SPACINGS, customLineSpacing, lineCount } from '../utils/paperSpacing';
import { zoomPercent } from '../utils/zoomLock';
import { LineSpacingSlider } from '../components/ui/LineSpacingSlider';
import { SegmentRow, SwitchRow } from '../components/settings/SettingsRows';

/** The open note's paper size. Only offered for notes whose size can change (not PDFs). */
export interface NotePageSizeControl {
  value: PaperSizeKind;
  onChange: (value: PaperSizeKind) => void;
  busy: boolean;
}

/** The open note's line spacing, offered for lined paper. */
export interface NoteLineSpacingControl {
  value: LineSpacing;
  onChange: (value: LineSpacing) => void;
  busy: boolean;
}

/** Square size of the open note's grid, dotted and graph paper. */
export interface NoteGridSpacingControl {
  value: GridSpacing;
  onChange: (value: GridSpacing) => void;
  busy: boolean;
}

/** Per-note zoom lock. Ratios are relative to fit-to-width. */
export interface NoteZoomLockControl {
  /** The locked ratio, or null while zoom is free. */
  ratio: number | null;
  /** The ratio the note would lock at right now. */
  currentRatio: () => number;
  onToggle: () => void;
}

export function NotePageSizeRow({ control }: { control: NotePageSizeControl }) {
  return <SegmentRow<PaperSizeKind> label={t.paper.pageSize} detail={t.paper.notePageSizeDetail}
    value={control.value} disabled={control.busy} onChange={control.onChange}
    choices={PAPER_SIZE_KINDS.map(kind => ({ value: kind, label: t.paper.sizeName[kind], testID: `note-page-size-${kind}` }))} />;
}

export function NoteGridSpacingRow({ control }: { control: NoteGridSpacingControl }) {
  return <SegmentRow<GridSpacing> label={t.paper.gridSpacingTitle} value={control.value} disabled={control.busy} onChange={control.onChange}
    choices={GRID_SPACINGS.map(value => ({ value, label: t.paper.gridSpacing[value], testID: `note-grid-spacing-${value}` }))} />;
}

export function NoteLineSpacingRows({ control }: { control: NoteLineSpacingControl }) {
  const theme = useTheme();
  return <View>
    <SegmentRow label={t.library.lineSpacingTitle} value={control.value} disabled={control.busy} onChange={control.onChange}
      choices={(['standard', 'narrow', 'compact'] as const).map(value => ({
        value: value as LineSpacing, label: t.library.lineSpacing[value], testID: `note-line-spacing-${value}`,
      }))} />
    <View style={styles.slider}>
      <LineSpacingSlider value={lineCount(control.value)}
        onCommit={value => control.onChange(customLineSpacing(value))} disabled={control.busy}
        label={t.library.customSpacing} unit={t.library.linesPerPage}
        color={theme.colors.text} muted={theme.colors.textSecondary} accent={theme.colors.accent} />
    </View>
  </View>;
}

/**
 * "Lock zoom at 140%". The percentage is the locked zoom while locked, and
 * otherwise the zoom it would lock at; the canvas cannot zoom while the menu
 * covers it, so reading it on render is current.
 */
export function NoteZoomLockRow({ control }: { control: NoteZoomLockControl }) {
  const locked = control.ratio !== null;
  return <SwitchRow testID="notebook-zoom-lock" label={t.zoomLock.lockAt(zoomPercent(control.ratio ?? control.currentRatio()))}
    detail={locked ? t.zoomLock.unlockHint : t.zoomLock.lockHint}
    value={locked} onChange={value => { if (value !== locked) control.onToggle(); }} />;
}

const styles = StyleSheet.create({
  slider: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
});
