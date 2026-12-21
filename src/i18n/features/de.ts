// Seitengrößen, Seiten-Papierkorb, Zoomsperre, Textmarkerspitzen und Stiftgesten.
import type { FeatureStrings } from './en';

export const featuresDe: FeatureStrings = {
  paper: {
    pageSize: "Seitengröße",
    sizeName: { letter: "US-Letter", a4: "A4" },
    sizeDetail: { letter: "8,5 x 11 in", a4: "210 x 297 mm" },
    pdfKeepsSize: "Importierte PDFs behalten ihre eigene Seitengröße.",
    defaultPageSize: "Standard-Seitengröße",
    defaultPageSizeDetail: "Gilt für neue Notizen. Exportierte PDFs werden genau in dieser Größe gedruckt.",
    notePageSize: "Seitengröße dieser Notiz",
    notePageSizeDetail: "Beim Ändern bleibt alles, was du geschrieben hast, auf jeder Seite an seiner Stelle.",
    pdfPageSizeLocked: "Diese Notiz verwendet die Seitengröße ihres PDFs.",
    shrinkTitle: "Einige Inhalte passen nicht",
    shrinkBody: (pages: string) =>
      `Inhalte unten auf Seite ${pages} liegen unterhalb des neuen Seitenrands. Sie werden auf der nächsten Seite fortgesetzt, statt abgeschnitten zu werden.`,
    shrinkBodyAddsPage: (pages: string) =>
      `Inhalte unten auf Seite ${pages} liegen unterhalb des neuen Seitenrands. Sie werden auf der nächsten Seite fortgesetzt, und am Ende wird eine leere Seite für sie hinzugefügt.`,
    shrinkConfirm: "Seitengröße ändern",
    changeFailed: "Die Seitengröße konnte nicht geändert werden. Deine Notiz wurde nicht verändert.",
  },
  pageTrash: {
    title: "Papierkorb",
    empty: "Der Papierkorb ist leer.",
    folderPrefix: "Ordner",
    restore: "Wiederherstellen",
    deletePermanently: "Endgültig löschen",
    deletePermanentlyTitle: "Endgültig löschen?",
    folderDeleteBody: "Der Ordner und sein restlicher Inhalt können nicht wiederhergestellt werden.",
    pageDeleteBody: (label: string) => `${label} kann nicht wiederhergestellt werden.`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n${count === 1 ? "Ihre gelöschte Seite im Papierkorb wird" : `Ihre ${count} gelöschten Seiten im Papierkorb werden`} ebenfalls gelöscht.`,
    updateFailed: "Papierkorb konnte nicht aktualisiert werden",
    pageOf: (pageNumber: number, title: string) => `Seite ${pageNumber} von ${title}`,
    deletedPages: (count: number) => count === 1 ? "1 gelöschte Seite ist ebenfalls im Papierkorb" : `${count} gelöschte Seiten sind ebenfalls im Papierkorb`,
    noteAlsoInTrash: "Die zugehörige Notiz ist ebenfalls im Papierkorb",
    noteGone: "Die zugehörige Notiz existiert nicht mehr",
    deletePageA11y: (pageNumber: number) => `Seite ${pageNumber} löschen`,
    restoreNoteTitle: "Auch die Notiz wiederherstellen?",
    restoreNoteBody: (title: string) => `${title} ist im Papierkorb. Wenn du diese Seite wiederherstellst, wird auch die Notiz wiederhergestellt.`,
    restoreAsNoteTitle: "Als neue Notiz wiederherstellen?",
    restoreAsNoteBody: (title: string) =>
      `${title} existiert nicht mehr. Die Seite wird als neue Notiz mit diesem Titel wiederhergestellt. Eine Seite aus einem PDF behält ihre Handschrift, Texte und Bilder auf leerem Papier.`,
    deleteTitle: (pageNumber: number) => `Seite ${pageNumber} löschen?`,
    deleteBody: "Die Seite und alles darauf wird in den Papierkorb verschoben. Du kannst sie in der Bibliothek aus dem Papierkorb wiederherstellen.",
  },
  highlighterTip: {
    label: "Spitze",
    round: "Rund",
    chisel: "Keil",
  },
  zoomLock: {
    label: "Zoom sperren",
    lockHint: "Behält den aktuellen Zoom bei. Scrollen und Blättern funktionieren weiterhin.",
    unlockHint: "Erlaubt wieder Zoomen mit zwei Fingern und Doppeltippen.",
    lockedAt: (percent: string) => `Gesperrt bei ${percent}`,
    saveFailed: "Zoomsperre konnte nicht gesichert werden",
  },
  pencilGestures: {
    longSqueeze: "Langes Drücken",
    longSqueezeDetail: "Halte den Druck eine halbe Sekunde. Kurzes Drücken löst weiterhin die Drücken-Aktion aus.",
    stylusTitle: "Eingabestift",
    stylusIntro: "Lege fest, was passiert, wenn du die Taste an der Seite deines Stifts drückst, z. B. die S Pen-Taste.",
    stylusButton: "Seitentaste",
    stylusButtonDetail: "Wirkt, wenn die Taste gedrückt wird, während der Stift nah am oder auf dem Bildschirm ist.",
  },
};
