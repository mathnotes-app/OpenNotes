// Formati pagina, cestino delle pagine, blocco zoom, punte dell'evidenziatore e gesti della penna.
import type { FeatureStrings } from './en';

export const featuresIt: FeatureStrings = {
  paper: {
    pageSize: "Formato pagina",
    sizeName: { letter: "Letter (USA)", a4: "A4" },
    sizeDetail: { letter: "8,5 x 11 in", a4: "210 x 297 mm" },
    pdfKeepsSize: "I PDF importati mantengono il proprio formato pagina.",
    notePageSizeDetail: "Cambiandolo, tutto ciò che hai scritto resta al suo posto su ogni pagina.",
    shrinkTitle: "Alcuni contenuti non entrano",
    shrinkBody: (pages: string) =>
      `I contenuti in fondo alla pagina ${pages} finiscono oltre il nuovo bordo della pagina. Continueranno nella pagina successiva invece di essere tagliati.`,
    shrinkBodyAddsPage: (pages: string) =>
      `I contenuti in fondo alla pagina ${pages} finiscono oltre il nuovo bordo della pagina. Continueranno nella pagina successiva e alla fine verrà aggiunta una pagina vuota per contenerli.`,
    shrinkConfirm: "Cambia formato pagina",
    changeFailed: "Impossibile cambiare il formato pagina. La tua nota non è stata modificata.",
    choosePageType: "Scegli il tipo di pagina",
    gridSpacingTitle: "Dimensione dei quadretti",
    gridSpacing: { '5mm': "5 mm", 'quarter-inch': "1/4 in", '10mm': "1 cm", large: "Grande" },
  },
  pageTrash: {
    title: "Cestino",
    empty: "Il Cestino è vuoto.",
    folderPrefix: "Cartella",
    restore: "Ripristina",
    deletePermanently: "Elimina definitivamente",
    deletePermanentlyTitle: "Eliminare definitivamente?",
    folderDeleteBody: "La cartella e il contenuto rimanente non potranno essere recuperati.",
    pageDeleteBody: (label: string) => `${label} non potrà essere recuperata.`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n${count === 1 ? "Anche la sua pagina eliminata nel Cestino verrà eliminata" : `Anche le sue ${count} pagine eliminate nel Cestino verranno eliminate`}.`,
    updateFailed: "Impossibile aggiornare il Cestino",
    pageOf: (pageNumber: number, title: string) => `Pagina ${pageNumber} di ${title}`,
    deletedPages: (count: number) => count === 1 ? "Anche 1 pagina eliminata è nel Cestino" : `Anche ${count} pagine eliminate sono nel Cestino`,
    noteAlsoInTrash: "Anche la sua nota è nel Cestino",
    noteGone: "La sua nota non esiste più",
    deletePageA11y: (pageNumber: number) => `Elimina pagina ${pageNumber}`,
    restoreNoteTitle: "Ripristinare anche la nota?",
    restoreNoteBody: (title: string) => `${title} è nel Cestino. Ripristinando questa pagina verrà ripristinata anche la nota.`,
    restoreAsNoteTitle: "Ripristinare come nuova nota?",
    restoreAsNoteBody: (title: string) =>
      `${title} non esiste più. La pagina verrà ripristinata come nuova nota con quel titolo. Una pagina di un PDF conserva scrittura a mano, testo e immagini su carta bianca.`,
    deleteTitle: (pageNumber: number) => `Eliminare la pagina ${pageNumber}?`,
    deleteBody: "La pagina e tutto ciò che contiene vengono spostati nel Cestino. Puoi ripristinarla dal Cestino nella libreria.",
  },
  highlighterTip: {
    label: "Punta",
    round: "Tonda",
    chisel: "A scalpello",
  },
  penPressure: {
    label: "Pressione",
    detail: "Se disattivata, il tratto ha sempre lo stesso spessore con qualsiasi pressione o inclinazione",
    even: "Spessore uniforme",
  },
  zoomLock: {
    lockHint: "Mantiene lo zoom attuale. Scorrimento e cambio pagina con lo swipe funzionano ancora.",
    unlockHint: "Consente di nuovo lo zoom con pizzico e doppio tocco.",
    lockAt: (percent: string) => `Blocca lo zoom al ${percent}`,
    chipA11y: (percent: string) => `Zoom bloccato al ${percent}`,
    saveFailed: "Impossibile salvare il blocco zoom",
  },
  pencilGestures: {
    stylusTitle: "Pennino",
    stylusIntro: "Scegli cosa succede quando premi il tasto laterale del pennino, come il tasto della S Pen.",
    stylusButton: "Tasto laterale",
    stylusButtonDetail: "Agisce quando il tasto viene premuto con il pennino vicino o sullo schermo.",
  },
};
