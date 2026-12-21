import type { FeatureStrings } from './en';

export const featuresPt: FeatureStrings = {
  paper: {
    pageSize: "Tamanho da página",
    sizeName: { letter: "Carta (EUA)", a4: "A4" },
    sizeDetail: { letter: "8,5 x 11 pol.", a4: "210 x 297 mm" },
    pdfKeepsSize: "PDFs importados mantêm o próprio tamanho de página.",
    defaultPageSize: "Tamanho de página padrão",
    defaultPageSizeDetail: "Usado em novas notas. PDFs exportados são impressos exatamente neste tamanho.",
    notePageSize: "Tamanho de página desta nota",
    notePageSizeDetail: "Ao alterá-lo, tudo o que você escreveu fica no mesmo lugar em cada página.",
    pdfPageSizeLocked: "Esta nota usa o tamanho de página do seu PDF.",
    shrinkTitle: "Parte do conteúdo não vai caber",
    shrinkBody: (pages: string) =>
      `O conteúdo perto do fim da página ${pages} fica abaixo da nova borda da página. Ele continuará na página seguinte em vez de ser cortado.`,
    shrinkBodyAddsPage: (pages: string) =>
      `O conteúdo perto do fim da página ${pages} fica abaixo da nova borda da página. Ele continuará na página seguinte, e uma página em branco será adicionada no final para acomodá-lo.`,
    shrinkConfirm: "Alterar tamanho da página",
    changeFailed: "Não foi possível alterar o tamanho da página. Sua nota não foi modificada.",
  },
  pageTrash: {
    title: "Lixo",
    empty: "O Lixo está vazio.",
    folderPrefix: "Pasta",
    restore: "Restaurar",
    deletePermanently: "Apagar permanentemente",
    deletePermanentlyTitle: "Apagar permanentemente?",
    folderDeleteBody: "A pasta e o conteúdo restante não poderão ser recuperados.",
    pageDeleteBody: (label: string) => `Não será possível recuperar ${label}.`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n${count === 1 ? "A página apagada dela que está no Lixo também será apagada" : `As ${count} páginas apagadas dela que estão no Lixo também serão apagadas`}.`,
    updateFailed: "Não foi possível atualizar o Lixo",
    pageOf: (pageNumber: number, title: string) => `Página ${pageNumber} de ${title}`,
    deletedPages: (count: number) =>
      count === 1 ? "1 página apagada também está no Lixo" : `${count} páginas apagadas também estão no Lixo`,
    noteAlsoInTrash: "A nota dela também está no Lixo",
    noteGone: "A nota dela não existe mais",
    deletePageA11y: (pageNumber: number) => `Apagar página ${pageNumber}`,
    restoreNoteTitle: "Restaurar a nota também?",
    restoreNoteBody: (title: string) =>
      `${title} está no Lixo. Restaurar esta página também restaura a nota.`,
    restoreAsNoteTitle: "Restaurar como nova nota?",
    restoreAsNoteBody: (title: string) =>
      `${title} não existe mais. A página será restaurada como uma nova nota com esse título. Uma página de PDF mantém a escrita à mão, o texto e as imagens em papel em branco.`,
    deleteTitle: (pageNumber: number) => `Apagar a página ${pageNumber}?`,
    deleteBody: "A página e tudo o que há nela vão para o Lixo. Você pode restaurá-la pelo Lixo na biblioteca.",
  },
  highlighterTip: {
    label: "Ponta",
    round: "Redonda",
    chisel: "Chanfrada",
  },
  zoomLock: {
    label: "Bloquear zoom",
    lockHint: "Mantém o zoom atual. Rolar e deslizar entre páginas continuam funcionando.",
    unlockHint: "Permite novamente o zoom com pinça e toque duplo.",
    lockedAt: (percent: string) => `Bloqueado em ${percent}`,
    saveFailed: "Não foi possível salvar o bloqueio de zoom",
  },
  pencilGestures: {
    longSqueeze: "Apertar e segurar",
    longSqueezeDetail: "Mantenha o aperto por meio segundo. Um aperto rápido continua executando a ação de apertar.",
    stylusTitle: "Caneta stylus",
    stylusIntro: "Escolha o que acontece ao pressionar o botão lateral da sua caneta stylus, como o botão da S Pen.",
    stylusButton: "Botão lateral",
    stylusButtonDetail: "Funciona quando o botão é pressionado com a caneta perto ou sobre a tela.",
  },
};
