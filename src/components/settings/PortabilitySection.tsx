import React from 'react';
import { Platform } from 'react-native';
import { useLibraryTransfer } from '../../hooks/useLibraryTransfer';
import { t } from '../../i18n';
import { mirrorSupported } from '../../services/portable/pdfMirror';
import { AutoSavePdfRows } from './AutoSavePdfRows';
import { LibraryJobPanel } from './LibraryJobPanel';
import { LinkRow, SettingsSection } from './SettingsRows';

/** Auto-save PDFs, "Export all notes" and "Restore from export". Hidden on builds without the native module. */
export function PortabilitySection() {
  const { active, exportAll, importNotes, cancel } = useLibraryTransfer();
  if (!mirrorSupported) return null;
  return <SettingsSection title={t.portable.section} testID="settings-section-portability">
    <AutoSavePdfRows />
    <LinkRow testID="export-library" icon="archive-outline" label={t.portable.exportAll}
      detail={t.portable.exportAllDetail} onPress={() => { void exportAll(); }} />
    <LinkRow testID="import-library" icon="download-outline" label={t.portable.importNotes}
      detail={Platform.OS === 'ios' ? t.portable.importDetail : t.portable.importDetailZip}
      onPress={() => { void importNotes(); }} />
    <LibraryJobPanel transfer={active} onCancel={cancel} />
  </SettingsSection>;
}
