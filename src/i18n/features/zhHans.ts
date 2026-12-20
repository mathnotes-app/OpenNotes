import type { FeatureStrings } from './en';

export const featuresZhHans: FeatureStrings = {
  paper: {
    pageSize: "页面尺寸",
    sizeName: { letter: "美式信纸", a4: "A4" },
    sizeDetail: { letter: "8.5 x 11 英寸", a4: "210 x 297 毫米" },
    pdfKeepsSize: "导入的 PDF 保留其原有页面尺寸。",
    defaultPageSize: "默认页面尺寸",
    defaultPageSizeDetail: "用于新笔记。导出的 PDF 将按此尺寸精确打印。",
    notePageSize: "此笔记的页面尺寸",
    notePageSizeDetail: "更改后，你在每页写下的内容都会保持原位。",
    pdfPageSizeLocked: "此笔记使用其 PDF 的页面尺寸。",
    shrinkTitle: "部分内容放不下",
    shrinkBody: (pages: string) =>
      `第 ${pages} 页底部附近的内容超出了新的页面边缘。这些内容将延续到下一页，而不会被裁掉。`,
    shrinkBodyAddsPage: (pages: string) =>
      `第 ${pages} 页底部附近的内容超出了新的页面边缘。这些内容将延续到下一页，并会在末尾添加一个空白页来容纳它们。`,
    shrinkConfirm: "更改页面尺寸",
    changeFailed: "无法更改页面尺寸。你的笔记未被修改。",
  },
  pageTrash: {
    title: "废纸篓",
    empty: "废纸篓为空。",
    folderPrefix: "文件夹",
    restore: "恢复",
    deletePermanently: "永久删除",
    deletePermanentlyTitle: "要永久删除吗？",
    folderDeleteBody: "该文件夹及其剩余内容将无法恢复。",
    pageDeleteBody: (label: string) => `${label}将无法恢复。`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n它在废纸篓中的 ${count} 个已删除页面也将一并删除。`,
    updateFailed: "无法更新废纸篓",
    pageOf: (pageNumber: number, title: string) => `“${title}”第 ${pageNumber} 页`,
    deletedPages: (count: number) => `另有 ${count} 个已删除页面也在废纸篓中`,
    noteAlsoInTrash: "其所属笔记也在废纸篓中",
    noteGone: "其所属笔记已不存在",
    deletePageA11y: (pageNumber: number) => `删除第 ${pageNumber} 页`,
    restoreNoteTitle: "同时恢复笔记？",
    restoreNoteBody: (title: string) => `${title}在废纸篓中。恢复此页面也会恢复该笔记。`,
    restoreAsNoteTitle: "恢复为新笔记？",
    restoreAsNoteBody: (title: string) =>
      `${title}已不存在。此页面将恢复为使用该标题的新笔记。来自 PDF 的页面会在空白纸张上保留手写、文本和图片。`,
    deleteTitle: (pageNumber: number) => `删除第 ${pageNumber} 页？`,
    deleteBody: "此页面及其上的所有内容将移到废纸篓。你可以从资料库的废纸篓中恢复。",
  },
  highlighterTip: {
    label: "笔头",
    round: "圆头",
    chisel: "斜头",
  },
  zoomLock: {
    label: "锁定缩放",
    lockHint: "保持当前缩放比例。滚动和滑动翻页仍可使用。",
    unlockHint: "重新允许双指捏合和轻点两下缩放。",
    lockedAt: (percent: string) => `已锁定为 ${percent}`,
    saveFailed: "无法保存缩放锁定",
  },
  pencilGestures: {
    longSqueeze: "长捏合",
    longSqueezeDetail: "捏住半秒钟。快速捏合仍执行捏合操作。",
    stylusTitle: "触控笔",
    stylusIntro: "选择按下触控笔侧面按钮（如 S Pen 按钮）时执行的操作。",
    stylusButton: "侧面按钮",
    stylusButtonDetail: "在笔靠近或接触屏幕时按下按钮即可生效。",
  },
};
