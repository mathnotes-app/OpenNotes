import React from 'react';
import { usePreferences, type DefaultPaper } from '../../hooks/Preferences';
import { useTheme } from '../../hooks/useTheme';
import { changeOptions, useNotebookOptions } from '../../notebookTools/preferences';
import { t } from '../../i18n';
import { PAPER_CHOICES, parsePaperChoice } from '../../utils/defaultPaper';
import { paperName } from '../../utils/paperName';
import { SegmentRow, SettingsSection, SwitchRow } from './SettingsRows';

/** Paper color for all notes, offered in Settings and in each note's ••• menu. */
export function PaperColorRow({ testIDPrefix }: { testIDPrefix: string }) {
  const theme = useTheme();
  const { paper } = useNotebookOptions(theme.isDark);
  return <SegmentRow label={t.settings.paperColor} detail={t.settings.paperColorDetail} value={paper}
    onChange={value => changeOptions({ paper: value })}
    choices={[
      { value: 'auto', label: t.settings.paperMatchApp, testID: `${testIDPrefix}-auto` },
      { value: 'light', label: t.settings.paperWhite, testID: `${testIDPrefix}-light` },
      { value: 'dark', label: t.settings.paperDark, testID: `${testIDPrefix}-dark` },
    ]} />;
}

/**
 * Set-once paper behavior for all notes. Options for the open note (its page
 * size and line spacing) live in the note's ••• menu, and new notes take the
 * page size last picked in the new-note sheet.
 */
export function PagesPaperSection() {
  const theme = useTheme();
  const { defaultPaper, setDefaultPaper } = usePreferences();
  const { pull } = useNotebookOptions(theme.isDark);
  const defaultChoices = [
    { value: 'ask' as DefaultPaper, label: t.settings.askEveryTime, testID: 'default-paper-ask' },
    ...PAPER_CHOICES.map(choice => {
      const { type, lineSpacing } = parsePaperChoice(choice);
      return { value: choice as DefaultPaper, label: paperName(type, lineSpacing), testID: `default-paper-${choice}` };
    }),
  ];
  return <SettingsSection title={t.settings.sections.pagesPaper} testID="settings-section-pages">
    <PaperColorRow testIDPrefix="paper-color" />
    <SwitchRow testID="pull-to-add-page" label={t.settings.pullToAdd}
      detail={pull ? t.settings.pullToAddOnDetail : t.settings.pullToAddOffDetail}
      value={pull} onChange={value => changeOptions({ pull: value })} />
    <SegmentRow wrap label={t.settings.defaultPaper} detail={t.settings.defaultPaperDetail}
      value={defaultPaper} onChange={setDefaultPaper} choices={defaultChoices} />
  </SettingsSection>;
}
