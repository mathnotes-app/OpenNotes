# Android release (Google Play)

Package `com.builderpro.opennotes`, target SDK 36 (Play's requirement for new
apps and updates since August 31, 2026), min SDK 24. The Play listing lives in
`fastlane/metadata/android/en-US` (fastlane `supply` layout); the answers for the
Play Console forms are in `data-safety.md` and `content-rating.md` here.

## Upload key

The upload key is created once and never committed:

```
~/.opennotes-android/upload-keystore.jks      # PKCS12, RSA 4096, alias opennotes-upload
~/.opennotes-android/keystore.properties      # chmod 600
```

`keystore.properties` holds `storeFile` (relative to that file or absolute),
`storePassword`, `keyAlias` and `keyPassword`. `android/app/build.gradle` reads,
in order:

1. `OPENNOTES_UPLOAD_STORE_FILE`, `OPENNOTES_UPLOAD_STORE_PASSWORD`,
   `OPENNOTES_UPLOAD_KEY_ALIAS`, `OPENNOTES_UPLOAD_KEY_PASSWORD`
2. the file named by `OPENNOTES_KEYSTORE_PROPERTIES`, else `~/.opennotes-android/keystore.properties`

A release task without a key fails. `-PopennotesAllowDebugSigning=true` signs a
release with the debug key; CI uses it only for emulator smoke tests, and such a
build must never be uploaded.

Back the keystore and its password up somewhere safe (a password manager).
With Play App Signing, Google holds the app signing key; a lost upload key can
be reset from Play Console, but only after a support request and a waiting period.

## CI signing (one-time secret setup)

`.github/workflows/android.yml` signs the AAB and APK when these repository
secrets exist, otherwise it produces debug-signed smoke-test builds:

```
gh secret set ANDROID_UPLOAD_KEYSTORE_BASE64 < <(base64 -i ~/.opennotes-android/upload-keystore.jks)
gh secret set ANDROID_UPLOAD_KEYSTORE_PASSWORD   # value of storePassword
gh secret set ANDROID_UPLOAD_KEY_ALIAS --body opennotes-upload
```

(The PKCS12 store uses the same password for the store and the key.) The
bundle is the `opennotes-android-aab` artifact of the workflow run; the run
summary says whether it was signed with the upload key.

## Signing a CI build locally without the Android SDK

Play accepts app bundles signed with `jarsigner` (part of the JDK). From a
debug-signed CI artifact:

```
cp app-release.aab opennotes-1.4.0-17.aab
zip -d opennotes-1.4.0-17.aab 'META-INF/*'        # drop the debug signature
jarsigner -sigalg SHA256withRSA -digestalg SHA-256 \
  -keystore ~/.opennotes-android/upload-keystore.jks opennotes-1.4.0-17.aab opennotes-upload
jarsigner -verify opennotes-1.4.0-17.aab
```

## Release checklist

1. Bump `versionCode`/`versionName` in `android/app/build.gradle` and `app.json`
   (`expo.android.versionCode`, `expo.version`), and add
   `fastlane/metadata/android/en-US/changelogs/<versionCode>.txt`.
2. Run the Android workflow; the `Release build` job verifies target SDK,
   permissions, 16 KB native alignment and ABIs, and both emulator smoke jobs
   must pass.
3. Upload the signed AAB to the internal testing track, then promote.
   `fastlane supply --aab <file> --track internal --json_key <service-account.json> --package_name com.builderpro.opennotes`
   uploads the listing from `fastlane/metadata/android` together with the bundle.
