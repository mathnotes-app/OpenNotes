// Tamaños de página, papelera de páginas, bloqueo de zoom, puntas de marcador y gestos del lápiz.
import type { FeatureStrings } from './en';

export const featuresEs: FeatureStrings = {
  paper: {
    pageSize: "Tamaño de página",
    sizeName: { letter: "Carta (EE. UU.)", a4: "A4" },
    sizeDetail: { letter: "8,5 x 11 in", a4: "210 x 297 mm" },
    pdfKeepsSize: "Los PDF importados conservan su propio tamaño de página.",
    defaultPageSize: "Tamaño de página predeterminado",
    defaultPageSizeDetail: "Se usa en las notas nuevas. Los PDF exportados se imprimen exactamente a este tamaño.",
    notePageSize: "Tamaño de página de esta nota",
    notePageSizeDetail: "Al cambiarlo, todo lo que escribiste se queda en su sitio en cada página.",
    pdfPageSizeLocked: "Esta nota usa el tamaño de página de su PDF.",
    shrinkTitle: "Parte del contenido no cabe",
    shrinkBody: (pages: string) =>
      `El contenido cerca del final de la página ${pages} queda por debajo del nuevo borde de página. Continuará en la página siguiente en lugar de cortarse.`,
    shrinkBodyAddsPage: (pages: string) =>
      `El contenido cerca del final de la página ${pages} queda por debajo del nuevo borde de página. Continuará en la página siguiente y se añadirá una página en blanco al final para alojarlo.`,
    shrinkConfirm: "Cambiar tamaño de página",
    changeFailed: "No se pudo cambiar el tamaño de página. Tu nota no se ha modificado.",
  },
  pageTrash: {
    title: "Papelera",
    empty: "La Papelera está vacía.",
    folderPrefix: "Carpeta",
    restore: "Restaurar",
    deletePermanently: "Eliminar definitivamente",
    deletePermanentlyTitle: "¿Eliminar definitivamente?",
    folderDeleteBody: "La carpeta y el contenido que le queda no se podrán recuperar.",
    pageDeleteBody: (label: string) => `${label} no se podrá recuperar.`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n${count === 1 ? "Su página eliminada que está en la Papelera también se eliminará" : `Sus ${count} páginas eliminadas que están en la Papelera también se eliminarán`}.`,
    updateFailed: "No se pudo actualizar la Papelera",
    pageOf: (pageNumber: number, title: string) => `Página ${pageNumber} de ${title}`,
    deletedPages: (count: number) => count === 1 ? "También hay 1 página eliminada en la Papelera" : `También hay ${count} páginas eliminadas en la Papelera`,
    noteAlsoInTrash: "Su nota también está en la Papelera",
    noteGone: "Su nota ya no existe",
    deletePageA11y: (pageNumber: number) => `Eliminar la página ${pageNumber}`,
    restoreNoteTitle: "¿Restaurar también la nota?",
    restoreNoteBody: (title: string) => `${title} está en la Papelera. Al restaurar esta página también se restaura la nota.`,
    restoreAsNoteTitle: "¿Restaurar como nota nueva?",
    restoreAsNoteBody: (title: string) =>
      `${title} ya no existe. La página se restaurará como una nota nueva con ese título. Una página de un PDF conserva su escritura a mano, texto e imágenes sobre papel en blanco.`,
    deleteTitle: (pageNumber: number) => `¿Eliminar la página ${pageNumber}?`,
    deleteBody: "La página y todo su contenido se moverán a la Papelera. Puedes restaurarla desde la Papelera en la biblioteca.",
  },
  highlighterTip: {
    label: "Punta",
    round: "Redonda",
    chisel: "Biselada",
  },
  zoomLock: {
    label: "Bloquear zoom",
    lockHint: "Mantiene el zoom actual. Puedes seguir desplazándote y deslizando entre páginas.",
    unlockHint: "Vuelve a permitir el zoom con los dedos y con doble toque.",
    lockedAt: (percent: string) => `Bloqueado al ${percent}`,
    saveFailed: "No se pudo guardar el bloqueo de zoom",
  },
  pencilGestures: {
    longSqueeze: "Apretar prolongadamente",
    longSqueezeDetail: "Mantén el apretón medio segundo. Un apretón rápido sigue haciendo la acción de apretar.",
    stylusTitle: "Lápiz óptico",
    stylusIntro: "Elige qué ocurre al pulsar el botón lateral de tu lápiz, como el botón del S Pen.",
    stylusButton: "Botón lateral",
    stylusButtonDetail: "Se activa al pulsar el botón con el lápiz cerca de la pantalla o sobre ella.",
  },
};
