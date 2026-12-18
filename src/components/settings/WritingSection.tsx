import React from 'react';
import { usePreferences } from '../../hooks/Preferences';
import { t } from '../../i18n';
import { PAGE_DIRECTIONS, SMOOTHING_LEVELS } from '../../utils/inkPreferences';
import { SegmentRow, SettingsSection, SwitchRow } from './SettingsRows';

export function WritingSection() {
  const {
    returnToPen, setReturnToPen, holdToShape, setHoldToShape, keepScreenAwake, setKeepScreenAwake,
    smoothing, setSmoothing, pageDirection, setPageDirection,
  } = usePreferences();
  return <SettingsSection title={t.settings.sections.writing} testID="settings-section-writing">
    <SegmentRow label={t.writing.smoothing} detail={t.writing.smoothingDetail} value={smoothing} onChange={setSmoothing}
      choices={SMOOTHING_LEVELS.map(level => ({ value: level, label: t.writing.smoothingLevels[level], testID: `smoothing-${level}` }))} />
    <SegmentRow label={t.writing.pageLayout} detail={t.writing.pageLayoutDetail} value={pageDirection} onChange={setPageDirection}
      choices={PAGE_DIRECTIONS.map(direction => ({ value: direction, label: t.writing.pageDirections[direction], testID: `page-direction-${direction}` }))} />
    <SwitchRow testID="return-to-pen" label={t.preferences.returnToPen} detail={t.preferences.returnToPenDetail}
      value={returnToPen} onChange={setReturnToPen} />
    <SwitchRow testID="hold-to-shape" label={t.preferences.holdToShape} detail={t.preferences.holdToShapeDetail}
      value={holdToShape} onChange={setHoldToShape} />
    <SwitchRow testID="keep-screen-awake" label={t.settings.keepAwake} detail={t.settings.keepAwakeDetail}
      value={keepScreenAwake} onChange={setKeepScreenAwake} />
  </SettingsSection>;
}
