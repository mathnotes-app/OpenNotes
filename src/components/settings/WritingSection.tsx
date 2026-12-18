import React from 'react';
import { usePreferences } from '../../hooks/Preferences';
import { t } from '../../i18n';
import { SettingsSection, SwitchRow } from './SettingsRows';

export function WritingSection() {
  const { returnToPen, setReturnToPen, holdToShape, setHoldToShape, keepScreenAwake, setKeepScreenAwake } = usePreferences();
  return <SettingsSection title={t.settings.sections.writing} testID="settings-section-writing">
    <SwitchRow testID="return-to-pen" label={t.preferences.returnToPen} detail={t.preferences.returnToPenDetail}
      value={returnToPen} onChange={setReturnToPen} />
    <SwitchRow testID="hold-to-shape" label={t.preferences.holdToShape} detail={t.preferences.holdToShapeDetail}
      value={holdToShape} onChange={setHoldToShape} />
    <SwitchRow testID="keep-screen-awake" label={t.settings.keepAwake} detail={t.settings.keepAwakeDetail}
      value={keepScreenAwake} onChange={setKeepScreenAwake} />
  </SettingsSection>;
}
