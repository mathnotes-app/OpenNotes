// Formats de page, corbeille des pages, verrouillage du zoom, pointes de surligneur et gestes du stylet.
import type { FeatureStrings } from './en';

export const featuresFr: FeatureStrings = {
  paper: {
    pageSize: "Format de page",
    sizeName: { letter: "US Letter", a4: "A4" },
    sizeDetail: { letter: "8,5 x 11 po", a4: "210 x 297 mm" },
    pdfKeepsSize: "Les PDF importés conservent leur propre format de page.",
    defaultPageSize: "Format de page par défaut",
    defaultPageSizeDetail: "Utilisé pour les nouvelles notes. Les PDF exportés sont imprimés exactement à ce format.",
    notePageSize: "Format de page de cette note",
    notePageSizeDetail: "Le changer laisse tout ce que vous avez écrit à sa place sur chaque page.",
    pdfPageSizeLocked: "Cette note utilise le format de page de son PDF.",
    shrinkTitle: "Une partie du contenu ne tient pas",
    shrinkBody: (pages: string) =>
      `Le contenu en bas de la page ${pages} dépasse le nouveau bord de page. Il continuera sur la page suivante au lieu d’être coupé.`,
    shrinkBodyAddsPage: (pages: string) =>
      `Le contenu en bas de la page ${pages} dépasse le nouveau bord de page. Il continuera sur la page suivante, et une page vierge sera ajoutée à la fin pour l’accueillir.`,
    shrinkConfirm: "Changer le format",
    changeFailed: "Impossible de changer le format de page. Votre note n’a pas été modifiée.",
  },
  pageTrash: {
    title: "Corbeille",
    empty: "La corbeille est vide.",
    folderPrefix: "Dossier",
    restore: "Restaurer",
    deletePermanently: "Supprimer définitivement",
    deletePermanentlyTitle: "Supprimer définitivement ?",
    folderDeleteBody: "Le dossier et son contenu restant ne pourront pas être récupérés.",
    pageDeleteBody: (label: string) => `${label} ne pourra pas être récupérée.`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n${count === 1 ? "Sa page supprimée dans la corbeille sera également supprimée" : `Ses ${count} pages supprimées dans la corbeille seront également supprimées`}.`,
    updateFailed: "Impossible de mettre à jour la corbeille",
    pageOf: (pageNumber: number, title: string) => `Page ${pageNumber} de ${title}`,
    deletedPages: (count: number) => count === 1 ? "1 page supprimée se trouve aussi dans la corbeille" : `${count} pages supprimées se trouvent aussi dans la corbeille`,
    noteAlsoInTrash: "Sa note est aussi dans la corbeille",
    noteGone: "Sa note n’existe plus",
    deletePageA11y: (pageNumber: number) => `Supprimer la page ${pageNumber}`,
    restoreNoteTitle: "Restaurer aussi la note ?",
    restoreNoteBody: (title: string) => `${title} est dans la corbeille. Restaurer cette page restaure aussi la note.`,
    restoreAsNoteTitle: "Restaurer comme nouvelle note ?",
    restoreAsNoteBody: (title: string) =>
      `${title} n’existe plus. La page sera restaurée comme nouvelle note portant ce titre. Une page issue d’un PDF conserve son écriture manuscrite, son texte et ses images sur papier vierge.`,
    deleteTitle: (pageNumber: number) => `Supprimer la page ${pageNumber} ?`,
    deleteBody: "La page et tout son contenu sont placés dans la corbeille. Vous pouvez la restaurer depuis la corbeille dans la bibliothèque.",
  },
  highlighterTip: {
    label: "Pointe",
    round: "Ronde",
    chisel: "Biseautée",
  },
  zoomLock: {
    label: "Verrouiller le zoom",
    lockHint: "Conserve le zoom actuel. Le défilement et le balayage des pages restent possibles.",
    unlockHint: "Réactive le zoom par pincement et par double toucher.",
    lockedAt: (percent: string) => `Verrouillé à ${percent}`,
    saveFailed: "Impossible d’enregistrer le verrouillage du zoom",
  },
  pencilGestures: {
    longSqueeze: "Pression longue",
    longSqueezeDetail: "Maintenez la pression une demi-seconde. Une pression rapide déclenche toujours l’action de pression.",
    stylusTitle: "Stylet",
    stylusIntro: "Choisissez ce qui se passe quand vous appuyez sur le bouton latéral de votre stylet, comme le bouton du S Pen.",
    stylusButton: "Bouton latéral",
    stylusButtonDetail: "Agit lorsque le bouton est enfoncé pendant que le stylet est près de l’écran ou sur celui-ci.",
  },
};
