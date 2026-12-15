"""Supply a known file at the Files handoff on a disposable iOS test runner."""
import os
from pathlib import Path

if os.environ.get('GITHUB_ACTIONS') != 'true':
    raise SystemExit('Only run in a disposable Actions checkout')

picker = Path('node_modules/expo-document-picker/ios/DocumentPickerModule.swift')
source = picker.read_text()
present = '      currentVc.present(documentPickerVC, animated: true)'
assert source.count(present) == 1
fixture = '''      #if targetEnvironment(simulator)
      if ProcessInfo.processInfo.environment["OPENNOTES_PICK_TEST_PDF"] == "1" {
        let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
          .appendingPathComponent("picker-fixture.pdf")
        self.didPickDocumentsAt(urls: [file])
        return
      }
      #endif
'''
picker.write_text(source.replace(present, fixture + present))
