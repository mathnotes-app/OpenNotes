// Strings for page sizes, page trash, zoom lock, highlighter tips and Pencil
// gestures. Kept apart from the main catalog so each locale file stays small;
// every locale spreads its own copy, typed as FeatureStrings.
export const featuresEn = {
  paper: {
    pageSize: "Page size",
    sizeName: { letter: "US Letter", a4: "A4" },
    sizeDetail: { letter: "8.5 x 11 in", a4: "210 x 297 mm" },
    pdfKeepsSize: "Imported PDFs keep their own page size.",
    defaultPageSize: "Default page size",
    defaultPageSizeDetail: "Used for new notes. Exported PDFs print at this exact size.",
    notePageSize: "This note's page size",
    notePageSizeDetail: "Changing it keeps everything you wrote where it is on each page.",
    pdfPageSizeLocked: "This note uses the page size of its PDF.",
    shrinkTitle: "Some content won't fit",
    shrinkBody: (pages: string) =>
      `Content near the bottom of page ${pages} is below the new page edge. It will continue onto the next page instead of being cut off.`,
    shrinkBodyAddsPage: (pages: string) =>
      `Content near the bottom of page ${pages} is below the new page edge. It will continue onto the next page, and a blank page will be added at the end to hold it.`,
    shrinkConfirm: "Change page size",
    changeFailed: "The page size could not be changed. Your note was not modified.",
  },
  pageTrash: {
    title: "Trash",
    empty: "Trash is empty.",
    folderPrefix: "Folder",
    restore: "Restore",
    deletePermanently: "Delete permanently",
    deletePermanentlyTitle: "Delete permanently?",
    folderDeleteBody: "The folder and its remaining contents cannot be recovered.",
    pageDeleteBody: (label: string) => `${label} cannot be recovered.`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\nIts ${count === 1 ? "deleted page" : `${count} deleted pages`} in Trash will be deleted too.`,
    updateFailed: "Could not update Trash",
    pageOf: (pageNumber: number, title: string) => `Page ${pageNumber} of ${title}`,
    deletedPages: (count: number) => count === 1 ? "1 deleted page is also in Trash" : `${count} deleted pages are also in Trash`,
    noteAlsoInTrash: "Its note is in Trash too",
    noteGone: "Its note no longer exists",
    deletePageA11y: (pageNumber: number) => `Delete page ${pageNumber}`,
    restoreNoteTitle: "Restore the note too?",
    restoreNoteBody: (title: string) => `${title} is in Trash. Restoring this page also restores the note.`,
    restoreAsNoteTitle: "Restore as a new note?",
    restoreAsNoteBody: (title: string) =>
      `${title} no longer exists. The page will be restored as a new note with that title. A page from a PDF keeps its handwriting, text and images on blank paper.`,
    deleteTitle: (pageNumber: number) => `Delete page ${pageNumber}?`,
    deleteBody: "The page and everything on it moves to Trash. You can restore it from Trash in the library.",
  },
  highlighterTip: {
    label: "Tip",
    round: "Round",
    chisel: "Chisel",
  },
  zoomLock: {
    label: "Lock zoom",
    lockHint: "Keeps the current zoom. Scrolling and page swiping still work.",
    unlockHint: "Allows pinch and double-tap zoom again.",
    lockedAt: (percent: string) => `Locked at ${percent}`,
    saveFailed: "Could not save the zoom lock",
  },
  pencilGestures: {
    longSqueeze: "Long squeeze",
    longSqueezeDetail: "Hold the squeeze for half a second. A quick squeeze still does the squeeze action.",
    stylusTitle: "Stylus",
    stylusIntro: "Choose what happens when you press the button on the side of your stylus, such as the S Pen button.",
    stylusButton: "Side button",
    stylusButtonDetail: "Acts when the button is pressed while the pen is near or on the screen.",
  },
};

export type FeatureStrings = typeof featuresEn;
