import React from 'react';
import { StyleSheet, View } from 'react-native';
import { usePreferences, type DefaultPaper } from '../../hooks/Preferences';
import { useTheme } from '../../hooks/useTheme';
import { changeOptions, useNotebookOptions } from '../../notebookTools/preferences';
import { t } from '../../i18n';
import { spacing } from '../../theme/spacing';
import type { LineSpacing } from '../../types/note';
import { PAPER_CHOICES, parsePaperChoice } from '../../utils/defaultPaper';
import { paperName } from '../../utils/paperName';
import { customLineSpacing, lineCount } from '../../utils/paperSpacing';
import { LineSpacingSlider } from '../ui/LineSpacingSlider';
import { SegmentRow, SettingsSection, SwitchRow } from './SettingsRows';
import { PAPER_SIZE_KINDS, type NotePageSizeKind, type PaperSizeKind } from '../../utils/pageSize';

export interface NoteLineSpacingControl {
  value: LineSpacing;
  onChange: (value: LineSpacing) => void;
  busy: boolean;
}

/** The open note's paper size. PDF notes show their size as fixed. */
export interface NotePageSizeControl {
  value: NotePageSizeKind;
  onChange: (value: PaperSizeKind) => void;
  busy: boolean;
  /** PDF notes take their size from the document. */
  locked: boolean;
}

const pageSizeChoices = (prefix: string) => PAPER_SIZE_KINDS.map(kind => ({
  value: kind, label: `${t.paper.sizeName[kind]} (${t.paper.sizeDetail[kind]})`, testID: `${prefix}-${kind}`,
}));

export function PagesPaperSection({ noteLineSpacing, notePageSize }: {
  noteLineSpacing?: NoteLineSpacingControl;
  notePageSize?: NotePageSizeControl;
}) {
  const theme = useTheme();
  const { defaultPaper, setDefaultPaper, defaultPageSize, setDefaultPageSize } = usePreferences();
  const { paper, pull } = useNotebookOptions(theme.isDark);
  const defaultChoices = [
    { value: 'ask' as DefaultPaper, label: t.settings.askEveryTime, testID: 'default-paper-ask' },
    ...PAPER_CHOICES.map(choice => {
      const { type, lineSpacing } = parsePaperChoice(choice);
      return { value: choice as DefaultPaper, label: paperName(type, lineSpacing), testID: `default-paper-${choice}` };
    }),
  ];
  return <SettingsSection title={t.settings.sections.pagesPaper} testID="settings-section-pages">
    <SegmentRow label={t.settings.paperColor} detail={t.settings.paperColorDetail} value={paper}
      onChange={value => changeOptions({ paper: value })}
      choices={[
        { value: 'auto', label: t.settings.paperMatchApp, testID: 'paper-color-auto' },
        { value: 'light', label: t.settings.paperWhite, testID: 'paper-color-light' },
        { value: 'dark', label: t.settings.paperDark, testID: 'paper-color-dark' },
      ]} />
    <SwitchRow testID="pull-to-add-page" label={t.settings.pullToAdd}
      detail={pull ? t.settings.pullToAddOnDetail : t.settings.pullToAddOffDetail}
      value={pull} onChange={value => changeOptions({ pull: value })} />
    <SegmentRow wrap label={t.settings.defaultPaper} detail={t.settings.defaultPaperDetail}
      value={defaultPaper} onChange={setDefaultPaper} choices={defaultChoices} />
    <SegmentRow label={t.paper.defaultPageSize} detail={t.paper.defaultPageSizeDetail}
      value={defaultPageSize} onChange={setDefaultPageSize} choices={pageSizeChoices('default-page-size')} />
    {notePageSize ? notePageSize.locked
      ? <SegmentRow label={t.paper.notePageSize} detail={t.paper.pdfPageSizeLocked} value="pdf" disabled
        onChange={() => undefined} choices={[{ value: 'pdf', label: t.library.backgrounds.pdf, testID: 'note-page-size-pdf' }]} />
      : <SegmentRow<NotePageSizeKind> label={t.paper.notePageSize} detail={t.paper.notePageSizeDetail}
        value={notePageSize.value} disabled={notePageSize.busy}
        onChange={value => { if (value !== 'pdf') notePageSize.onChange(value); }}
        choices={pageSizeChoices('note-page-size')} />
      : null}
    {noteLineSpacing ? <View>
      <SegmentRow label={t.library.lineSpacingTitle} detail={t.settings.noteLineSpacingDetail}
        value={noteLineSpacing.value} disabled={noteLineSpacing.busy} onChange={noteLineSpacing.onChange}
        choices={(['standard', 'narrow', 'compact'] as const).map(value => ({
          value: value as LineSpacing, label: t.library.lineSpacing[value], testID: `note-line-spacing-${value}`,
        }))} />
      <View style={styles.slider}>
        <LineSpacingSlider value={lineCount(noteLineSpacing.value)}
          onCommit={value => noteLineSpacing.onChange(customLineSpacing(value))} disabled={noteLineSpacing.busy}
          label={t.library.customSpacing} unit={t.library.linesPerPage}
          color={theme.colors.text} muted={theme.colors.textSecondary} accent={theme.colors.accent} />
      </View>
    </View> : null}
  </SettingsSection>;
}

const styles = StyleSheet.create({
  slider: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
});
