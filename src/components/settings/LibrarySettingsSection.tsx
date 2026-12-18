import React from 'react';
import { usePreferences, type Appearance, type LibraryLayout } from '../../hooks/Preferences';
import { t } from '../../i18n';
import { SegmentRow, SettingsSection, SwitchRow } from './SettingsRows';

export function LibrarySettingsSection() {
  const { appearance, setAppearance, libraryLayout, setLibraryLayout, confirmTrash, setConfirmTrash } = usePreferences();
  return <SettingsSection title={t.settings.sections.library} testID="settings-section-library">
    <SegmentRow<Appearance> label={t.preferences.appearance} value={appearance} onChange={setAppearance} choices={[
      { value: 'system', label: t.preferences.system, testID: 'appearance-system' },
      { value: 'light', label: t.preferences.light, testID: 'appearance-light' },
      { value: 'dark', label: t.preferences.dark, testID: 'appearance-dark' },
    ]} />
    <SegmentRow<LibraryLayout> label={t.preferences.libraryView} value={libraryLayout} onChange={setLibraryLayout} choices={[
      { value: 'grid', label: t.preferences.grid, testID: 'library-layout-grid' },
      { value: 'columns', label: t.preferences.columns, testID: 'library-layout-columns' },
    ]} />
    <SwitchRow testID="confirm-trash" label={t.settings.confirmTrash} detail={t.settings.confirmTrashDetail}
      value={confirmTrash} onChange={setConfirmTrash} />
  </SettingsSection>;
}
