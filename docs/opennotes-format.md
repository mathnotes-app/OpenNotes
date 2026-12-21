# OpenNotes file formats

OpenNotes keeps your notes in open, documented formats so you can read them
without the app, move them between devices and write your own tools. This
document describes:

1. **The `.opennotes` notebook package.** One notebook, lossless.
2. **The library export (`.zip`).** All notebooks as PDFs plus `.opennotes`
   packages, in your folders.
3. **Auto-saved PDFs.** The folder OpenNotes keeps up to date for you.

All three are produced by the open-source code in this repository. The source
files are named below, and they are the reference if anything here is unclear.

## 1. The `.opennotes` notebook package

A package is a **directory** whose name ends in `.opennotes`. On Apple
platforms the directory is a document package (UTI
`com.builderpro.opennotes.notebook`, conforming to `com.apple.package`), so
Files shows it as a single document. The same layout is used inside the
library export and in the app's iCloud Drive folder.

| File | Required | Contents |
| --- | --- | --- |
| `manifest.json` | yes | Notebook metadata (below). At most 128 KiB. |
| `body.json` | when `hasBody` is true | Pages, ink, text boxes and image placements. |
| `source.pdf` | when `hasPdf` is true | The original PDF that an annotated notebook is drawn on, unchanged. |
| `asset-<n>.<ext>` | as referenced | Images and the custom cover. `<n>` is a decimal number. `<ext>` is one of `png jpg jpeg gif heic heif webp tif tiff bmp avif`. |
| `voice-<digits>.m4a` | as listed in `voice` | Voice recordings (AAC in MPEG-4). |
| `trashed-page-<n>.json` | as listed in `trashedPages` | A deleted page waiting in the notebook's Trash (below). `<n>` is a decimal number of at most six digits. |

Readers ignore any other file. Writers create no other file.

### `manifest.json`

```json
{
  "version": 1,
  "revision": "k2v9x0c1",
  "note": {
    "id": "m1abc23-4d5e",
    "title": "Linear algebra",
    "folderId": null,
    "createdAt": "2026-09-01T08:00:00.000Z",
    "updatedAt": "2026-12-19T21:14:03.120Z",
    "backgroundType": "lined",
    "lineSpacing": "standard",
    "gridSpacing": "5mm",
    "pageSize": { "kind": "a4", "widthPt": 595.28, "heightPt": 841.89 },
    "pdfUri": null,
    "thumbnailUri": null,
    "customCoverUri": null
  },
  "hasBody": true,
  "hasPdf": false,
  "cover": "asset-3.jpg",
  "voice": ["voice-1734642843120.m4a"],
  "trashedPages": ["trashed-page-0.json"]
}
```

| Field | Meaning |
| --- | --- |
| `version` | Always `1` for this layout. Readers reject other values. |
| `revision` | Random id of this write, `[A-Za-z0-9_-]{1,120}`. It changes on every save, so sync can tell versions apart. |
| `note` | The notebook's metadata, as defined by `NoteMetadata` in `src/types/note.ts`. `id` matches `[A-Za-z0-9_-]{1,120}`. Dates are ISO 8601. `backgroundType` is one of `plain lined grid dotted graph pdf`. `lineSpacing` is `standard`, `narrow`, `compact` or `custom-<number>`. Device-local fields (`folderId`, `pdfUri`, `thumbnailUri`, `customCoverUri`) are written as `null`; the package files replace them. Fields the reader does not define are ignored. |
| `note.pageSize` | Optional. The paper every page of the notebook is laid out on and exported to. `kind` is `letter` (612 by 792 points), `a4` (595.28 by 841.89 points) or `pdf`. For `letter` and `a4`, readers use those exact sizes and ignore `widthPt` and `heightPt`. For `pdf`, `widthPt` and `heightPt` are the size of the notebook's first PDF page, each from 72 to 14,400 points. A missing or unreadable `pageSize` means `letter`, the size of every notebook written before page sizes existed. |
| `note.gridSpacing` | Optional. Side of one square on grid, dotted and graph paper: `5mm`, `quarter-inch`, `10mm`, or `large`. The first three are physical sizes on the note's `pageSize`. `large` is 60 page units, about 14 squares across a page. Missing or unreadable: `large` when `backgroundType` is `grid`, `dotted` or `graph` (every such notebook written before this field existed), otherwise the usual size for the paper, `quarter-inch` on `letter` and `5mm` on anything else. |
| `hasBody` | Whether `body.json` exists. If it is false, the notebook is a single blank page (or blank pages over `source.pdf`). |
| `hasPdf` | Whether `source.pdf` exists. |
| `cover` | Optional. The `asset-*` file used as the custom cover. |
| `trashedPages` | Optional. The notebook's deleted pages in Trash, each a `trashed-page-<n>.json` file. No more than 10,000 entries, all unique. Library exports include them; packages synced through iCloud Drive leave them out, because a synced notebook is the live notebook rather than one device's Trash. iCloud Drive sync also ignores this field when it reads a package, since one notebook can be installed again on every update; only a library import installs these pages. |
| `voice` | Optional. Voice recordings, oldest first. Each name is `voice-<digits>.m4a`, where the digits are the recording time in milliseconds since 1970. No more than 10,000 entries, all unique. Older packages do not have this field. Packages synced through iCloud Drive leave it out so that older releases on your other devices can still read them; library exports include it. |

Reference: `src/services/iCloudNotebookFormat.ts` (`parseDriveManifest`) and
`src/services/iCloudNotebookFiles.ts`.

### `body.json`

`body.json` is the notebook as the drawing engine serializes it
(`SerializedNotebookData` in
[`@mathnotes/mobile-ink`](https://github.com/mathnotes-app/mobile-ink)).
Inside a package, every image reference is the name of an `asset-*` file
instead of a path on a device.

```json
{
  "version": "1.0",
  "originalCanvasWidth": 820,
  "pages": [
    {
      "id": "page-1",
      "title": "Page 1",
      "rotation": 0,
      "data": "{\"pages\":{\"0\":\"BAAAAAIAAAAA...\"}}",
      "pdfPageNumber": 1,
      "pageType": "pdf",
      "textBoxes": [
        { "id": "t1", "x": 64, "y": 120, "width": 300, "content": "Definition", "color": "#111113", "fontSize": 18 }
      ],
      "insertedElements": [
        { "id": "i1", "type": "image", "x": 80, "y": 400, "width": 320, "height": 240, "sourceUri": "asset-0.png" }
      ]
    }
  ]
}
```

- **Coordinates** are in page units, with the origin at the top left of the
  page. Every page is 820 units wide. Its height follows the notebook's
  `pageSize`: `round(820 * heightPt / widthPt)`, so 1061 for Letter and 1160
  for A4. The ratio is limited to between 1:4 and 4:1. Exports print each page
  on a sheet of exactly `widthPt` by `heightPt` points.
- **`pdfPageNumber`** (1-based) links a page to a page of `source.pdf`, and
  such a page has **`pageType`** `pdf`.
- **`paperType`** (optional) is the paper of a page that differs from the
  notebook's: `plain`, `lined`, `grid`, `dotted` or `graph`, drawn with the
  notebook's `lineSpacing` or `gridSpacing`. Missing or unknown means the
  notebook's `backgroundType`, or blank paper in a PDF notebook. It has no
  effect on a PDF page. Versions of OpenNotes without this field draw such a
  page on the notebook's paper; its content is unaffected.
- **Squares** are always square. When the page is not a whole number of them,
  the remainder is shared by opposite edges, and graph paper centers its
  heavier lines, five squares apart.
- **`data`** holds the page's ink. It is a JSON string,
  `{"pages":{"0":"<base64>"}}`. The base64 decodes to the mobile-ink stroke
  format, version 4. All numbers are little-endian, and floats are IEEE 754
  32-bit:
  - `uint32` version, then `uint32` stroke count.
  - Per stroke:
    - `uint8` eraser flag, `uint32` ARGB color, `float` width, `uint8` alpha.
    - `uint32` point count. Per point: `float` x, y, pressure, azimuth,
      altitude and calculated width.
    - `uint32` count of affected stroke indices, then each as `uint32`.
    - `float` original alpha.
    - `uint32` length, then the tool name in ASCII.
    - `uint32` eraser circle count. Per circle: `float` x, y and radius.

  The reference implementation is `cpp/DrawingSerialization.cpp` in
  mobile-ink. An empty string means a blank page. A stroke drawn with the
  pen's Pressure switch off is an ordinary `pen` stroke whose points all have
  pressure 1, an upright altitude and the same calculated width, so any
  version draws it evenly.
- **`textBoxes`** are typed text, in page points.
- **`insertedElements`** are images and rendered content. `sourceUri` and
  `renderedImageUri` name `asset-*` files.

### `trashed-page-<n>.json`

A page that was deleted from the notebook and can still be restored from
Trash:

```json
{
  "version": 1,
  "id": "m1abd77-1c2b",
  "noteId": "m1abc23-4d5e",
  "noteTitle": "Linear algebra",
  "pageNumber": 3,
  "originalIndex": 2,
  "remainingPageIds": ["page-1", "page-2", "page-4"],
  "trashedAt": "2026-12-18T10:31:00.000Z",
  "paper": { "backgroundType": "lined", "lineSpacing": "standard", "gridSpacing": "5mm", "pageSize": { "kind": "a4", "widthPt": 595.28, "heightPt": 841.89 } },
  "page": { "id": "page-3", "title": "Page 3", "rotation": 0, "data": "{\"pages\":{\"0\":\"BAAAAAEAAAAA...\"}}" }
}
```

- **`page`** is one page in the `body.json` page format. Its ink is
  self-contained (it does not depend on other pages' stroke order), and its
  image references name `asset-*` files of the same package.
- **`originalIndex`** (0-based) and **`remainingPageIds`** let Restore put the
  page back where it was. If the notebook's pages changed since, it goes at
  the end. **`pageNumber`** is the 1-based number shown in Trash.
- **`paper`** is the notebook's paper when the page was deleted. It rebuilds a
  notebook for the page if the original notebook is gone.
- On import, each entry gets a new `id` and the `noteId` and `noteTitle` of the
  notebook it arrives in.

Reference: `src/utils/pageTrash.ts` (`parseTrashedPage`).

### Reading a package safely

The app treats every package as untrusted input:

- `manifest.json` is size-limited and validated field by field.
- Asset, voice and deleted-page names must match the patterns above.
- Each `trashed-page-<n>.json` is size-limited like `body.json` and validated
  field by field before anything is written.
- Images are copied only from the package itself.
- A changed `source.pdf` never replaces an existing notebook's PDF; it arrives
  as a separate notebook.

## 2. The library export (`.zip`)

**Settings > Files & export > Export all notes (.zip)** writes one standard ZIP
archive (PKWARE APPNOTE). File names are UTF-8 (general purpose flag bit 11).
Entries are stored or deflated, and ZIP64 is used only when sizes require it.

```
README.txt
library.json
PDF/
  School/
    Math/
      Linear algebra.pdf
      Linear algebra (2).pdf
  Shopping list.pdf
Notebooks/
  School/
    Math/
      Linear algebra.opennotes/
        manifest.json
        body.json
        asset-0.png
      Linear algebra (2).opennotes/
        ...
  Shopping list.opennotes/
    manifest.json
    body.json
    voice-1734642843120.m4a
```

- **`PDF/`** has every notebook rendered with OpenNotes' vector PDF export,
  in the same folders as the app. These files are for reading and printing.
  Import never reads them.
- **`Notebooks/`** has every notebook as a lossless `.opennotes` package,
  including voice recordings and the notebook's deleted pages in Trash. Folder
  structure is the same as `PDF/`.
- Notebooks in Trash are not exported, and neither are their deleted pages. A
  notebook whose folder is in Trash is exported at the top level.
- **Page sizes.** Every PDF is printed on the notebook's paper (Letter or A4),
  and pages of an imported PDF keep their own size. Each package records
  `note.pageSize`, so an import lays the notebook out exactly as before.
- **Names** follow the rules in section 4. Two notebooks with the same title
  in the same folder become `Title.pdf` and `Title (2).pdf`, numbered in order
  of creation.

### `library.json`

```json
{
  "format": "opennotes-library",
  "version": 1,
  "exportedAt": "2026-12-20T18:02:11.000Z",
  "app": "OpenNotes <version> (<build>)",
  "folders": [
    { "id": "f1", "name": "School", "parentId": null, "createdAt": "...", "updatedAt": "..." },
    { "id": "f2", "name": "Math", "parentId": "f1", "createdAt": "...", "updatedAt": "..." }
  ],
  "notes": [
    {
      "id": "m1abc23-4d5e",
      "folderId": "f2",
      "package": "Notebooks/School/Math/Linear algebra.opennotes",
      "pdf": "PDF/School/Math/Linear algebra.pdf"
    }
  ]
}
```

- Paths are relative to `library.json` and use `/`.
- `pdf` is missing when a notebook could not be rendered. Its package is still
  complete.
- `folders` keeps the folder ids, names and dates exactly, so a restore onto a
  new device recreates the same library.

Reference: `src/services/portable/libraryArchive.ts`.

### Importing

**Settings > Files & export > Import notes** accepts a library export, any ZIP
that contains `.opennotes` packages, or (on iPhone and iPad) a single
`.opennotes` package. The importer:

- **Rejects the whole archive, before extracting anything, if any entry:**
  - is an absolute path, contains `..`, a backslash, a drive letter or a
    control character, or has a name component over 255 bytes;
  - is a symbolic link;
  - duplicates another name, ignoring case;
  - declares a size over the limits: 200,000 entries, 4 GiB per entry,
    64 GiB in total, 20,000 notebooks, 128 KiB per `manifest.json`.
- **Extracts only package files and `library.json`.** Output is capped at each
  entry's declared size and checked against its CRC-32. It does not start
  unless the device has room for everything it will extract, plus a margin.
- **Uses folders from `library.json` when it is present and valid.**
  Otherwise it rebuilds folders from the paths under `Notebooks/`.
  `__MACOSX/` and anything that is not inside a package are ignored.
- **Merges, never duplicates:**
  - A notebook already in the library with the same id and the same
    `updatedAt` is skipped, together with its deleted pages.
  - A notebook whose id is taken by a different note, or by one in Trash or
    deleted, arrives as a new copy.
  - Folders with the same id are reused.

Importing the same archive twice therefore changes nothing the second time.

## 3. Auto-saved PDFs

**Settings > Files & export > Auto-save PDFs** keeps an up-to-date PDF of
every notebook in a folder you choose. On iPhone and iPad this can be any
folder in Files: On My iPhone, iCloud Drive, or a File Provider such as a sync
app. On Android it can be any folder from a document provider. On iOS, **Also
save PDFs to iCloud Drive** does the same inside **Files > iCloud Drive >
OpenNotes > PDFs**.

- **Layout.** Paths mirror your library, as in the `PDF/` folder above. A
  renamed or moved notebook's file is renamed or moved; it is not written
  again.
- **Ownership.** OpenNotes records each file it writes, with its size and
  modification time, in its own storage (not in your folder). It deletes,
  renames or replaces only files it recorded and that are unchanged. The
  rules:
  - Files you add are never touched.
  - A PDF you edited elsewhere is kept, and the update is saved next to it
    with a new number.
  - Folders are removed only when OpenNotes created them and they are empty.
- **Page sizes.** PDFs are printed on the notebook's paper (Letter or A4), and
  pages of an imported PDF keep their own size. Changing a notebook's paper
  writes its PDF again.
- **Android PDFs.** On Android, every PDF (auto-saved or exported) has one
  lossless image per page. That image holds the page with its ink, photos and
  typed text, drawn at the screen's resolution. Typed text is part of that image,
  so it cannot be selected or searched in the PDF. On iPhone and iPad, ink and
  text stay vector.
- **Trash.** Moving a notebook to Trash removes its PDF; restoring it writes
  the PDF again. Deleting a page, or restoring one from Trash, writes the
  notebook's PDF again with its current pages. The PDF folder then always matches the notebooks you can
  open. The notebook itself stays recoverable in the app's Trash.
- **Turning it off** keeps every PDF already saved.
- **iCloud Drive.** Each device writes to its own folder. It is `PDFs` for
  the first device, and `PDFs (<device name>)` when another device already
  keeps `PDFs`. A hidden `.opennotes-pdfs.json` records which device owns the
  folder. iCloud Drive sync reads only top-level `.opennotes` packages, so
  these PDFs are never imported back or treated as conflicts.

Reference: `src/services/portable/mirrorPlan.ts`,
`src/services/portable/mirrorEngine.ts` and `src/services/portable/driveFolder.ts`.

## 4. File names

Titles become file names in the same way everywhere (export, auto-save and
the share sheet), so they work on macOS, Windows, Linux, Android and common
sync services:

- Unicode is normalized to NFC.
- Removed: invisible and bidirectional control characters, `< > : " / \ | ? *`,
  and control characters.
- Removed: leading dots, and trailing dots and spaces.
- Names are cut at 180 bytes of UTF-8, without splitting a character.
- Reserved Windows names (`CON`, `PRN`, `AUX`, `NUL`, `COM1` to `COM9`,
  `LPT1` to `LPT9`) get a leading `_`.
- An empty result becomes `Untitled`.
- Duplicates in one folder are numbered `Title (2)`, `Title (3)` and so on,
  ignoring case.

Reference: `src/services/portable/fileNames.ts`.

## Versioning

Readers reject a `version` they do not know rather than guess. New optional
fields may be added within a version, and readers ignore fields they do not
understand.
