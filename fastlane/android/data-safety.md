# Play Console: Data safety answers

Derived from the code in this repository (December 2026, version 1.3.9 / 17).

## Evidence

- No analytics, advertising, crash-reporting or attribution SDKs are linked
  (`package.json`; `android/app/build.gradle`). The only network-capable code
  is `Linking.openURL` for links the user taps (`src/services/externalLinks.ts`:
  Discord, GitHub, Play Store, privacy/support/terms pages), which open in the
  user's browser or the target app.
- `src/services/crashCapture.ts` / `crashReport.ts`: the last fatal JS error is
  written to the app cache on the device. It leaves the device only if the user
  taps Share on the error banner and picks a destination in the system share
  sheet. Nothing is sent automatically.
- Notes, PDFs, images, voice notes (`src/notebookTools/VoiceNotes.tsx`) and
  settings are stored in app-private storage.
- iCloud features are iOS-only and hidden on Android.
- `expo-store-review` uses the Google Play In-App Review API, which Google
  operates; OpenNotes receives no data from it.
- Android Auto Backup is enabled (`android:allowBackup="true"`). The backup is
  handled by Android and stored in the user's Google account under
  the user's backup settings; OpenNotes cannot read it.

## Answers

| Question | Answer |
| --- | --- |
| Does your app collect or share any of the required user data types? | **No** |
| (Skipped because of "No") Is all user data encrypted in transit? | n/a |
| (Skipped) Do you provide a way for users to request that their data is deleted? | n/a (no data is collected; uninstalling removes all local data) |

Permissions and why they do not create "collected" data:

| Permission | Use | Leaves the device? |
| --- | --- | --- |
| `CAMERA` | Capture a photo into a note (`expo-image-picker`) | No |
| `RECORD_AUDIO` | Record voice notes saved inside the notebook | No |
| `INTERNET` | Required by React Native; used only to open links in other apps | No user data sent |
| `VIBRATE` | Haptic feedback | No |

Photos come from the system Photo Picker and documents from the system
document picker, so no media/storage permissions are declared
(`READ/WRITE_EXTERNAL_STORAGE` are removed in the manifest).

Google's definition: data is "collected" when it is transmitted off the device
by the app or its libraries. User-initiated sharing through the Android share
sheet, and Android's own backup service, are not collection by the developer.
Confirm the backup interpretation against the current Play Console help text
when submitting.

Privacy policy URL: https://mathnotes-app.github.io/OpenNotes/privacy/
