import type { FeatureStrings } from './en';

export const featuresJa: FeatureStrings = {
  paper: {
    pageSize: "ページサイズ",
    sizeName: { letter: "USレター", a4: "A4" },
    sizeDetail: { letter: "8.5 x 11 インチ", a4: "210 x 297 mm" },
    pdfKeepsSize: "読み込んだPDFは元のページサイズのままです。",
    defaultPageSize: "デフォルトのページサイズ",
    defaultPageSizeDetail: "新規ノートに使用します。書き出したPDFはこのサイズのまま印刷されます。",
    notePageSize: "このノートのページサイズ",
    notePageSizeDetail: "変更しても、各ページに書いた内容の位置はそのままです。",
    pdfPageSizeLocked: "このノートはPDFのページサイズを使用しています。",
    shrinkTitle: "一部の内容が収まりません",
    shrinkBody: (pages: string) =>
      `${pages}ページの下端付近の内容が新しいページの端からはみ出します。切り取られずに次のページへ送られます。`,
    shrinkBodyAddsPage: (pages: string) =>
      `${pages}ページの下端付近の内容が新しいページの端からはみ出します。次のページへ送られ、それを収めるために最後に空白のページが追加されます。`,
    shrinkConfirm: "ページサイズを変更",
    changeFailed: "ページサイズを変更できませんでした。ノートは変更されていません。",
  },
  pageTrash: {
    title: "ゴミ箱",
    empty: "ゴミ箱は空です。",
    folderPrefix: "フォルダ",
    restore: "復元",
    deletePermanently: "完全に削除",
    deletePermanentlyTitle: "完全に削除しますか?",
    folderDeleteBody: "フォルダと残りの中身は復元できなくなります。",
    pageDeleteBody: (label: string) => `${label}は復元できなくなります。`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\nゴミ箱にあるこのノートの削除済みページ（${count}ページ）も削除されます。`,
    updateFailed: "ゴミ箱を更新できませんでした",
    pageOf: (pageNumber: number, title: string) => `${title}の${pageNumber}ページ`,
    deletedPages: (count: number) => `削除済みのページ${count}ページもゴミ箱にあります`,
    noteAlsoInTrash: "このページのノートもゴミ箱にあります",
    noteGone: "このページのノートはもう存在しません",
    deletePageA11y: (pageNumber: number) => `${pageNumber}ページを削除`,
    restoreNoteTitle: "ノートも復元しますか?",
    restoreNoteBody: (title: string) =>
      `${title}はゴミ箱にあります。このページを復元すると、ノートも復元されます。`,
    restoreAsNoteTitle: "新しいノートとして復元しますか?",
    restoreAsNoteBody: (title: string) =>
      `${title}はもう存在しません。このページは同じタイトルの新しいノートとして復元されます。PDFのページは、手書き、テキスト、画像を白紙の上に残して復元されます。`,
    deleteTitle: (pageNumber: number) => `${pageNumber}ページを削除しますか?`,
    deleteBody: "ページとその上のすべてがゴミ箱に移動します。ライブラリのゴミ箱から復元できます。",
  },
  highlighterTip: {
    label: "ペン先",
    round: "丸芯",
    chisel: "角芯",
  },
  zoomLock: {
    label: "ズームをロック",
    lockHint: "現在のズームを維持します。スクロールとページのスワイプは引き続き使えます。",
    unlockHint: "ピンチとダブルタップでのズームを再び許可します。",
    lockedAt: (percent: string) => `${percent}でロック中`,
    saveFailed: "ズームのロックを保存できませんでした",
  },
  pencilGestures: {
    longSqueeze: "長くスクイーズ",
    longSqueezeDetail: "0.5秒間スクイーズし続けます。素早いスクイーズでは通常のスクイーズの操作が実行されます。",
    stylusTitle: "スタイラス",
    stylusIntro: "スタイラスの側面にあるボタン（Sペンのボタンなど）を押したときの動作を選択します。",
    stylusButton: "サイドボタン",
    stylusButtonDetail: "ペンが画面に近いか触れている状態でボタンを押したときに動作します。",
  },
};
