import type { FeatureStrings } from './en';

export const featuresKo: FeatureStrings = {
  paper: {
    pageSize: "페이지 크기",
    sizeName: { letter: "US 레터", a4: "A4" },
    sizeDetail: { letter: "8.5 x 11인치", a4: "210 x 297mm" },
    pdfKeepsSize: "가져온 PDF는 원래 페이지 크기를 유지합니다.",
    notePageSizeDetail: "크기를 바꿔도 각 페이지에 쓴 내용은 그 자리에 그대로 유지됩니다.",
    shrinkTitle: "일부 내용이 들어가지 않습니다",
    shrinkBody: (pages: string) =>
      `${pages}페이지 하단 근처의 내용이 새 페이지 경계 밖에 있습니다. 잘리지 않고 다음 페이지로 이어집니다.`,
    shrinkBodyAddsPage: (pages: string) =>
      `${pages}페이지 하단 근처의 내용이 새 페이지 경계 밖에 있습니다. 다음 페이지로 이어지며, 이를 담기 위해 끝에 빈 페이지가 추가됩니다.`,
    shrinkConfirm: "페이지 크기 변경",
    changeFailed: "페이지 크기를 변경하지 못했습니다. 노트는 수정되지 않았습니다.",
    choosePageType: "페이지 종류 선택",
    gridSpacingTitle: "칸 크기",
    gridSpacing: { '5mm': "5 mm", 'quarter-inch': "1/4 in", '10mm': "1 cm", large: "크게" },
  },
  pageTrash: {
    title: "휴지통",
    empty: "휴지통이 비어 있습니다.",
    folderPrefix: "폴더",
    restore: "복원",
    deletePermanently: "영구 삭제",
    deletePermanentlyTitle: "영구 삭제할까요?",
    folderDeleteBody: "폴더와 남아 있는 내용은 복구할 수 없습니다.",
    pageDeleteBody: (label: string) => `${label}은(는) 복구할 수 없습니다.`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n휴지통에 있는 이 노트의 삭제된 페이지 ${count}개도 함께 삭제됩니다.`,
    updateFailed: "휴지통을 업데이트하지 못했습니다",
    pageOf: (pageNumber: number, title: string) => `${title}의 ${pageNumber}페이지`,
    deletedPages: (count: number) => `삭제된 페이지 ${count}개도 휴지통에 있습니다`,
    noteAlsoInTrash: "이 페이지의 노트도 휴지통에 있습니다",
    noteGone: "이 페이지의 노트가 더 이상 존재하지 않습니다",
    deletePageA11y: (pageNumber: number) => `${pageNumber}페이지 삭제`,
    restoreNoteTitle: "노트도 복원할까요?",
    restoreNoteBody: (title: string) => `${title}이(가) 휴지통에 있습니다. 이 페이지를 복원하면 노트도 함께 복원됩니다.`,
    restoreAsNoteTitle: "새 노트로 복원할까요?",
    restoreAsNoteBody: (title: string) =>
      `${title}이(가) 더 이상 존재하지 않습니다. 이 페이지는 같은 제목의 새 노트로 복원됩니다. PDF에서 온 페이지는 손글씨, 텍스트, 이미지가 빈 용지 위에 유지됩니다.`,
    deleteTitle: (pageNumber: number) => `${pageNumber}페이지를 삭제할까요?`,
    deleteBody: "페이지와 그 위의 모든 내용이 휴지통으로 이동합니다. 보관함의 휴지통에서 복원할 수 있습니다.",
  },
  highlighterTip: {
    label: "펜촉",
    round: "둥근형",
    chisel: "치즐형",
  },
  penPressure: {
    label: "필압",
    detail: "끄면 압력이나 기울기와 관계없이 같은 굵기로 그립니다",
    even: "균일한 굵기",
  },
  zoomLock: {
    lockHint: "현재 배율을 유지합니다. 스크롤과 페이지 스와이프는 계속 사용할 수 있습니다.",
    unlockHint: "핀치와 이중 탭으로 다시 확대/축소할 수 있습니다.",
    lockAt: (percent: string) => `${percent}에서 확대/축소 잠금`,
    chipA11y: (percent: string) => `확대/축소가 ${percent}에서 잠김`,
    saveFailed: "확대/축소 잠금을 저장하지 못했습니다",
  },
  pencilGestures: {
    stylusTitle: "스타일러스",
    stylusIntro: "S펜 버튼처럼 스타일러스 측면에 있는 버튼을 눌렀을 때의 동작을 선택하세요.",
    stylusButton: "측면 버튼",
    stylusButtonDetail: "펜이 화면 가까이 있거나 화면에 닿아 있을 때 버튼을 누르면 작동합니다.",
  },
};
