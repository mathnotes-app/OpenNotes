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

export interface NoteLineSpacingControl {
  value: LineSpacing;
  onChange: (value: LineSpacing) => void;
  busy: boolean;
}

export function PagesPaperSection({ noteLineSpacing }: { noteLineSpacing?: NoteLineSpacingControl }) {
  const theme = useTheme();
  const { defaultPaper, setDefaultPaper } = usePreferences();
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
