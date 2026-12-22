# OpenNotes

English | [简体中文](README.zh-CN.md)

Free, open-source handwritten notes and PDF annotation for iPad and iPhone.

[Download on the App Store](https://apps.apple.com/app/id6771224004) · [Drawing engine](https://github.com/mathnotes-app/mobile-ink) · [Report a bug](https://github.com/mathnotes-app/OpenNotes/issues)

Write with Apple Pencil, mark up PDFs, and organize your notebooks into folders. No account required. The app and its native drawing engine are both open source under Apache-2.0.

<p>
  <img src="docs/assets/handwritten-notes.png" alt="Handwritten biology notes in OpenNotes on iPad" width="360" />
  <img src="docs/assets/pdf-annotation.png" alt="An imported PDF with handwritten annotations and highlights" width="360" />
</p>

<p>
  <a href="https://github.com/mathnotes-app/OpenNotes/actions/workflows/ci.yml"><img src="https://github.com/mathnotes-app/OpenNotes/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="https://github.com/mathnotes-app/OpenNotes/blob/main/LICENSE"><img src="https://img.shields.io/github/license/mathnotes-app/OpenNotes" alt="license" /></a>
  <a href="https://github.com/mathnotes-app/mobile-ink"><img src="https://img.shields.io/badge/powered%20by-Mobile%20Ink-0a7cff" alt="Powered by Mobile Ink" /></a>
</p>

The iPad and iPhone app is available on the App Store. This repository also includes an Android project you can build from source.

## Features

- Apple Pencil and touch-friendly native ink powered by Mobile Ink.
- Plain, lined, grid, graph, dotted, and PDF-backed notebooks.
- Folder and note library with local thumbnails.
- PDF import from picker, share/open-in flows, and multi-page notebooks. Pick several PDFs, or a `.zip` of PDFs, to import them at once with their folders.
- Bring your notes from GoodNotes or Notability as PDFs: export them there as PDF (one note, or the whole library as a `.zip`) and import them with **+**. Handwriting becomes the page background, so it stays visible and printable and you can write on top of it, but it cannot be erased or recolored. OpenNotes does not open `.goodnotes` or Notability `.note` files directly.
- Image and text objects on top of handwritten pages.
- PDF export for sharing notebooks outside the app.
- Auto-save PDFs: an always up-to-date PDF of every note in a folder you choose (Files on iOS, any document provider on Android), organized like your library.
- Export all notes as one `.zip` with every note as a PDF plus a lossless `.opennotes` copy, and restore it on any device with **Restore from export**. The formats are [documented openly](docs/opennotes-format.md).
- Search across every note: handwriting, PDF text and text boxes, read on-device. Find in a note, and copy a lasso selection as an image or as text.
- Optional iCloud Drive notebooks on iOS, accessible in Files.
- Local-first storage with no account system and no analytics.

## Building a Drawing App?

OpenNotes is a complete app built with [`@mathnotes/mobile-ink`](https://github.com/mathnotes-app/mobile-ink), the React Native ink engine extracted from MathNotes. The engine provides native drawing, selection, zoom, scrolling, and a continuous notebook canvas. OpenNotes adds the library, folders, document storage, and import/export flows.

Use this repository to explore a working integration, or start with the engine's [quickstart](https://github.com/mathnotes-app/mobile-ink#quickstart) to add handwriting to your own app.

## Development

This repo contains an Expo dev-client app with native iOS and Android projects. Expo Go is not supported because Mobile Ink includes native code.

```sh
npm ci --legacy-peer-deps
npm run typecheck
```

Run on a device or simulator:

```sh
npx expo run:ios
npx expo run:android
```

For a physical iOS device:

```sh
npx expo run:ios --device
```

## Repository Layout

- `app/` - Expo Router screens for the library, folders, and editor.
- `src/components/` - reusable library and editor UI.
- `src/services/` - local note, folder, PDF, image, and export storage.
- `ios/` and `android/` - generated native projects required by the dev-client app.

## Privacy

OpenNotes stores notes, imported PDFs, images, and thumbnails on your device. It does not require an app account or include analytics SDKs or tracking.

Search reads handwriting, PDF text and text boxes entirely on your device: Apple's Vision and PDFKit on iOS, and bundled open-source models (PaddleOCR PP-OCRv5 on ONNX Runtime) plus PdfBox-Android on Android. Nothing is sent over the network. The search index is kept next to your notes, deleted with them, and left out of device and iCloud backups; the app rebuilds it after a restore.

On iOS, iCloud backup is enabled by default when available and can be turned off in the app. It stores recovery data in your iCloud account.

To sync a notebook between devices, use **Add to iCloud Drive** in its menu. Find it under **Files → iCloud Drive → OpenNotes**. Devices signed into the same Apple Account can open the file in Files or enable **iCloud Drive** in OpenNotes to see it in the library. Editing stays local while the notebook is open. Changes sync when you return to the library, and concurrent edits can appear as separate conflict copies. Library folders are local to each device. Deleting a local library copy keeps the iCloud file. Use Files to remove a file from iCloud Drive.

**Auto-save PDFs** (Settings → Files & export) writes PDFs only to the folder you pick, using the permission you grant in the system folder picker. OpenNotes changes or deletes only PDFs it wrote and that nobody else has changed since; files you add or edit there are left alone. To read your PDFs on other devices, choose a folder in iCloud Drive. These PDFs are copies for reading and are never imported back.

OpenNotes does not show an **On My iPhone → OpenNotes** folder. iOS can only expose the app's entire Documents directory there, which holds the internal library database and note bodies; editing those in Files could damage your notes. To keep PDFs on the device, choose any folder under **On My iPhone** (for example a new "OpenNotes PDFs" folder) in Auto-save PDFs.

**Export all notes** creates a `.zip` on your device and opens the share sheet; nothing is uploaded unless you choose a destination. **Restore from export** and PDF imports are checked as untrusted input before anything is extracted.

If you export, share, back up, or import files through another app or operating-system service, that service's behavior is outside OpenNotes.

Public legal and support pages:

- [Privacy Policy](https://mathnotes-app.github.io/OpenNotes/privacy/)
- [Terms of Use](https://mathnotes-app.github.io/OpenNotes/terms/)
- [Support](https://mathnotes-app.github.io/OpenNotes/support/)

## Contributing

Bug reports, feature requests, and focused pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Useful contributions include reproducing a bug on your device, improving translations, documenting setup problems, or fixing an issue. Include your device, OS version, and steps to reproduce when reporting a bug, and please avoid attaching private notes or documents to public issues.

For ink-engine bugs or reusable canvas work, the engine repo is [`mathnotes-app/mobile-ink`](https://github.com/mathnotes-app/mobile-ink).

You can also reach Mark on X: [@markpm39](https://x.com/markpm39).

## Security

Please report security issues privately. See [SECURITY.md](SECURITY.md).

## License

Apache-2.0. Copyright BuilderPro LLC.

The Android app bundles third-party components for on-device search; see [NOTICE](NOTICE):

- PaddleOCR PP-OCRv5 mobile detection and recognition models (Apache-2.0, PaddlePaddle Authors), fetched at build time from pinned, checksummed revisions by `android/app/ocr/ocr-models.gradle`.
- ONNX Runtime for Android (MIT, Microsoft Corporation). Its usage telemetry is removed from the app: the manifest drops its startup provider and network-state permission, recognition turns telemetry off, and the release check fails if either returns.
- PdfBox-Android (Apache-2.0), a port of Apache PDFBox.
