import type { FeatureStrings } from './en';

export const featuresNl: FeatureStrings = {
  paper: {
    pageSize: "Paginaformaat",
    sizeName: { letter: "US Letter", a4: "A4" },
    sizeDetail: { letter: "8,5 x 11 inch", a4: "210 x 297 mm" },
    pdfKeepsSize: "Geïmporteerde PDF’s behouden hun eigen paginaformaat.",
    defaultPageSize: "Standaard paginaformaat",
    defaultPageSizeDetail: "Wordt gebruikt voor nieuwe notities. Geëxporteerde PDF’s worden op precies dit formaat afgedrukt.",
    notePageSize: "Paginaformaat van deze notitie",
    notePageSizeDetail: "Bij een wijziging blijft alles wat je hebt geschreven op dezelfde plek op elke pagina staan.",
    pdfPageSizeLocked: "Deze notitie gebruikt het paginaformaat van de PDF.",
    shrinkTitle: "Niet alles past",
    shrinkBody: (pages: string) =>
      `Inhoud onderaan pagina ${pages} valt buiten de nieuwe paginarand. Die loopt door op de volgende pagina in plaats van te worden afgesneden.`,
    shrinkBodyAddsPage: (pages: string) =>
      `Inhoud onderaan pagina ${pages} valt buiten de nieuwe paginarand. Die loopt door op de volgende pagina, en aan het eind wordt een lege pagina toegevoegd om die op te vangen.`,
    shrinkConfirm: "Wijzig paginaformaat",
    changeFailed: "Het paginaformaat kon niet worden gewijzigd. Je notitie is niet aangepast.",
  },
  pageTrash: {
    title: "Prullenmand",
    empty: "De prullenmand is leeg.",
    folderPrefix: "Map",
    restore: "Zet terug",
    deletePermanently: "Verwijder definitief",
    deletePermanentlyTitle: "Definitief verwijderen?",
    folderDeleteBody: "De map en de resterende inhoud kunnen niet worden hersteld.",
    pageDeleteBody: (label: string) => `${label} kan niet worden hersteld.`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n${count === 1 ? "De verwijderde pagina" : `De ${count} verwijderde pagina’s`} in de prullenmand ${count === 1 ? "wordt" : "worden"} ook verwijderd.`,
    updateFailed: "Kon de prullenmand niet bijwerken",
    pageOf: (pageNumber: number, title: string) => `Pagina ${pageNumber} van ${title}`,
    deletedPages: (count: number) =>
      count === 1 ? "Er staat ook 1 verwijderde pagina in de prullenmand" : `Er staan ook ${count} verwijderde pagina’s in de prullenmand`,
    noteAlsoInTrash: "De notitie staat ook in de prullenmand",
    noteGone: "De notitie bestaat niet meer",
    deletePageA11y: (pageNumber: number) => `Verwijder pagina ${pageNumber}`,
    restoreNoteTitle: "Ook de notitie terugzetten?",
    restoreNoteBody: (title: string) =>
      `${title} staat in de prullenmand. Als je deze pagina terugzet, wordt de notitie ook teruggezet.`,
    restoreAsNoteTitle: "Terugzetten als nieuwe notitie?",
    restoreAsNoteBody: (title: string) =>
      `${title} bestaat niet meer. De pagina wordt teruggezet als nieuwe notitie met die titel. Een pagina uit een PDF behoudt het handschrift, de tekst en de afbeeldingen op blanco papier.`,
    deleteTitle: (pageNumber: number) => `Pagina ${pageNumber} verwijderen?`,
    deleteBody: "De pagina en alles erop gaan naar de prullenmand. Je kunt de pagina terugzetten vanuit de prullenmand in de bibliotheek.",
  },
  highlighterTip: {
    label: "Punt",
    round: "Rond",
    chisel: "Beitel",
  },
  zoomLock: {
    label: "Zoom vergrendelen",
    lockHint: "Houdt het huidige zoomniveau vast. Scrollen en tussen pagina’s vegen werken nog steeds.",
    unlockHint: "Staat knijpen en dubbeltikken om te zoomen weer toe.",
    lockedAt: (percent: string) => `Vergrendeld op ${percent}`,
    saveFailed: "Kon de zoomvergrendeling niet bewaren",
  },
  pencilGestures: {
    longSqueeze: "Lang knijpen",
    longSqueezeDetail: "Houd het knijpen een halve seconde vast. Kort knijpen voert nog steeds de knijpactie uit.",
    stylusTitle: "Stylus",
    stylusIntro: "Kies wat er gebeurt als je op de knop aan de zijkant van je stylus drukt, zoals de S Pen-knop.",
    stylusButton: "Zijknop",
    stylusButtonDetail: "Werkt als de knop wordt ingedrukt terwijl de pen bij of op het scherm is.",
  },
};
