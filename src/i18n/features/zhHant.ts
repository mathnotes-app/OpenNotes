import type { FeatureStrings } from './en';

export const featuresZhHant: FeatureStrings = {
  paper: {
    pageSize: "頁面尺寸",
    sizeName: { letter: "美式信紙", a4: "A4" },
    sizeDetail: { letter: "8.5 x 11 英吋", a4: "210 x 297 公釐" },
    pdfKeepsSize: "匯入的 PDF 會保留原本的頁面尺寸。",
    notePageSizeDetail: "變更後，你在每一頁寫下的內容都會保持原位。",
    shrinkTitle: "部分內容放不下",
    shrinkBody: (pages: string) =>
      `第 ${pages} 頁底部附近的內容超出新的頁面邊緣。這些內容會延續到下一頁，而不會被裁切。`,
    shrinkBodyAddsPage: (pages: string) =>
      `第 ${pages} 頁底部附近的內容超出新的頁面邊緣。這些內容會延續到下一頁，並會在最後加入一個空白頁來容納。`,
    shrinkConfirm: "變更頁面尺寸",
    changeFailed: "無法變更頁面尺寸。你的筆記未被修改。",
    choosePageType: "選擇頁面類型",
    gridSpacingTitle: "方格大小",
    gridSpacing: { '5mm': "5 公釐", 'quarter-inch': "1/4 英吋", '10mm': "1 公分", large: "大" },
  },
  pageTrash: {
    title: "垃圾桶",
    empty: "垃圾桶是空的。",
    folderPrefix: "資料夾",
    restore: "復原",
    deletePermanently: "永久刪除",
    deletePermanentlyTitle: "要永久刪除嗎？",
    folderDeleteBody: "此資料夾及其剩餘內容將無法復原。",
    pageDeleteBody: (label: string) => `${label}將無法復原。`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n它在垃圾桶中的 ${count} 個已刪除頁面也會一併刪除。`,
    updateFailed: "無法更新垃圾桶",
    pageOf: (pageNumber: number, title: string) => `「${title}」第 ${pageNumber} 頁`,
    deletedPages: (count: number) => `另有 ${count} 個已刪除頁面也在垃圾桶中`,
    noteAlsoInTrash: "其所屬筆記也在垃圾桶中",
    noteGone: "其所屬筆記已不存在",
    deletePageA11y: (pageNumber: number) => `刪除第 ${pageNumber} 頁`,
    restoreNoteTitle: "同時復原筆記？",
    restoreNoteBody: (title: string) => `${title}在垃圾桶中。復原此頁面也會復原該筆記。`,
    restoreAsNoteTitle: "復原為新筆記？",
    restoreAsNoteBody: (title: string) =>
      `${title}已不存在。此頁面會復原為使用該標題的新筆記。來自 PDF 的頁面會在空白紙張上保留手寫、文字和圖片。`,
    deleteTitle: (pageNumber: number) => `刪除第 ${pageNumber} 頁？`,
    deleteBody: "此頁面及其上的所有內容會移到垃圾桶。你可以從資料庫的垃圾桶中復原。",
  },
  highlighterTip: {
    label: "筆頭",
    round: "圓頭",
    chisel: "斜頭",
  },
  penPressure: {
    label: "壓感",
    detail: "關閉後，無論壓力或傾斜如何，筆畫粗細都保持一致",
    even: "粗細一致",
  },
  zoomLock: {
    lockHint: "保持目前的縮放比例。捲動和滑動翻頁仍可使用。",
    unlockHint: "重新允許雙指開合和點兩下縮放。",
    lockAt: (percent: string) => `將縮放鎖定在 ${percent}`,
    chipA11y: (percent: string) => `縮放已鎖定在 ${percent}`,
    saveFailed: "無法儲存縮放鎖定",
  },
  pencilGestures: {
    stylusTitle: "觸控筆",
    stylusIntro: "選擇按下觸控筆側邊按鈕（例如 S Pen 按鈕）時要執行的動作。",
    stylusButton: "側邊按鈕",
    stylusButtonDetail: "在筆靠近或接觸螢幕時按下按鈕即可生效。",
  },
};
