import type { FeatureStrings } from './en';

function ruPlural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export const featuresRu: FeatureStrings = {
  paper: {
    pageSize: "Размер страницы",
    sizeName: { letter: "Letter (США)", a4: "A4" },
    sizeDetail: { letter: "8,5 x 11 дюймов", a4: "210 x 297 мм" },
    pdfKeepsSize: "Импортированные PDF сохраняют собственный размер страниц.",
    defaultPageSize: "Размер страницы по умолчанию",
    defaultPageSizeDetail: "Используется для новых заметок. Экспортированные PDF печатаются точно в этом размере.",
    notePageSize: "Размер страницы этой заметки",
    notePageSizeDetail: "При изменении всё написанное остаётся на своих местах на каждой странице.",
    pdfPageSizeLocked: "Эта заметка использует размер страницы своего PDF.",
    shrinkTitle: "Часть содержимого не поместится",
    shrinkBody: (pages: string) =>
      `Содержимое у нижнего края страницы ${pages} оказывается за новой границей страницы. Оно перейдёт на следующую страницу, а не будет обрезано.`,
    shrinkBodyAddsPage: (pages: string) =>
      `Содержимое у нижнего края страницы ${pages} оказывается за новой границей страницы. Оно перейдёт на следующую страницу, а в конце будет добавлена пустая страница, чтобы его вместить.`,
    shrinkConfirm: "Изменить размер страницы",
    changeFailed: "Не удалось изменить размер страницы. Заметка не изменена.",
  },
  pageTrash: {
    title: "Корзина",
    empty: "Корзина пуста.",
    folderPrefix: "Папка",
    restore: "Восстановить",
    deletePermanently: "Удалить навсегда",
    deletePermanentlyTitle: "Удалить навсегда?",
    folderDeleteBody: "Папку и оставшееся в ней содержимое нельзя будет восстановить.",
    pageDeleteBody: (label: string) => `${label}: восстановить будет невозможно.`,
    noteDeleteWithPages: (title: string, count: number) =>
      `${title}\n\n${count === 1
        ? "Её удалённая страница в корзине тоже будет удалена."
        : `Её ${count} ${ruPlural(count, "удалённая страница", "удалённые страницы", "удалённых страниц")} в корзине тоже ${ruPlural(count, "будет удалена", "будут удалены", "будут удалены")}.`}`,
    updateFailed: "Не удалось обновить корзину",
    pageOf: (pageNumber: number, title: string) => `Страница ${pageNumber} из «${title}»`,
    deletedPages: (count: number) =>
      `В корзине также ${count} ${ruPlural(count, "удалённая страница", "удалённые страницы", "удалённых страниц")}`,
    noteAlsoInTrash: "Её заметка тоже в корзине",
    noteGone: "Её заметки больше не существует",
    deletePageA11y: (pageNumber: number) => `Удалить страницу ${pageNumber}`,
    restoreNoteTitle: "Восстановить и заметку?",
    restoreNoteBody: (title: string) =>
      `«${title}» находится в корзине. При восстановлении этой страницы заметка тоже будет восстановлена.`,
    restoreAsNoteTitle: "Восстановить как новую заметку?",
    restoreAsNoteBody: (title: string) =>
      `«${title}» больше не существует. Страница будет восстановлена как новая заметка с этим названием. Страница из PDF сохранит рукописные записи, текст и изображения на чистой бумаге.`,
    deleteTitle: (pageNumber: number) => `Удалить страницу ${pageNumber}?`,
    deleteBody: "Страница и всё, что на ней, будут перемещены в корзину. Восстановить её можно из корзины в библиотеке.",
  },
  highlighterTip: {
    label: "Наконечник",
    round: "Круглый",
    chisel: "Скошенный",
  },
  zoomLock: {
    label: "Зафиксировать масштаб",
    lockHint: "Сохраняет текущий масштаб. Прокрутка и перелистывание страниц продолжают работать.",
    unlockHint: "Снова разрешает масштабирование щипком и двойным касанием.",
    lockedAt: (percent: string) => `Зафиксировано на ${percent}`,
    saveFailed: "Не удалось сохранить фиксацию масштаба",
  },
  pencilGestures: {
    longSqueeze: "Долгое сжатие",
    longSqueezeDetail: "Удерживайте сжатие полсекунды. Быстрое сжатие по-прежнему выполняет действие сжатия.",
    stylusTitle: "Стилус",
    stylusIntro: "Выберите, что происходит при нажатии кнопки на боковой стороне стилуса, например кнопки S Pen.",
    stylusButton: "Боковая кнопка",
    stylusButtonDetail: "Срабатывает, когда кнопка нажата, а перо находится рядом с экраном или касается его.",
  },
};
