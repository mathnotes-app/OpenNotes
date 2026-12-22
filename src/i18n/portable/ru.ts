import type { PortableStrings } from './en';

/** one, few, many: 1 заметка, 2 заметки, 5 заметок. */
function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export const portable: PortableStrings = {
  section: 'Файлы и экспорт',
  autoSave: 'Автосохранение PDF',
  autoSaveDetail: 'Хранит актуальный PDF каждой заметки в выбранной папке, с теми же папками, что и в библиотеке.',
  autoSaveDriveHint: 'Выберите папку в iCloud Drive, чтобы читать PDF на других устройствах.',
  chooseFolder: 'Выбрать папку',
  chooseFolderAgain: 'Выбрать папку заново',
  savingTo: (folder: string) => `Сохранение в «${folder}»`,
  saveNow: 'Сохранить PDF сейчас',
  saving: 'Сохранение PDF…',
  waiting: (count: number) => `${count} ${plural(count, 'PDF ожидает', 'PDF ожидают', 'PDF ожидают')} сохранения`,
  lastSaved: (time: string) => `Актуально на ${time}`,
  notSavedYet: 'PDF ещё не сохранялись',
  offDetail: 'Уже сохранённые PDF останутся в папке.',
  errorPermission: 'OpenNotes больше не может сохранять в эту папку. Выберите её заново, чтобы продолжить.',
  errorMissing: 'Папка не найдена. Возможно, её переместили или удалили. Выберите папку, чтобы продолжить.',
  errorFull: 'Недостаточно места для сохранения PDF. Освободите место и нажмите «Сохранить PDF сейчас».',
  errorUnavailable: 'Папка сейчас недоступна. OpenNotes попробует снова.',
  errorIo: 'Не удалось сохранить некоторые PDF. OpenNotes попробует снова.',
  failedNotes: (titles: string) => `Не удалось создать PDF для: ${titles}`,
  keptEdited: (count: number) =>
    `${count} ${plural(count, 'PDF был изменён', 'PDF были изменены', 'PDF были изменены')} вне OpenNotes: оригиналы сохранены, обновления записаны рядом.`,
  andMore: (count: number) => `и ещё ${count}`,
  exportAll: 'Экспортировать все заметки',
  exportAllDetail: 'Файл .zip: каждая заметка в PDF и копия OpenNotes без потерь (.opennotes), с вашими папками.',
  importNotes: 'Восстановить из экспорта',
  importDetail: 'Восстанавливает экспорт OpenNotes (.zip или .opennotes). Уже имеющиеся заметки не дублируются.',
  importDetailZip: 'Восстанавливает экспорт OpenNotes (.zip). Уже имеющиеся заметки не дублируются.',
  exportTitle: 'Экспорт всех заметок',
  importTitle: 'Импорт заметок',
  preparing: 'Подготовка…',
  finishing: 'Завершение…',
  sharing: 'Открывается меню «Поделиться»',
  progressCount: (done: number, total: number) => `${done} из ${total} ${plural(total, 'заметки', 'заметок', 'заметок')}`,
  elapsed: (time: string) => `Прошло ${time}`,
  exportDoneTitle: 'Экспорт завершён',
  exportDone: (count: number) => `Экспортировано: ${count} ${plural(count, 'заметка', 'заметки', 'заметок')}.`,
  exportNoShare: 'На этом устройстве недоступна функция «Поделиться», поэтому файл не удалось передать.',
  exportSkipped: (titles: string) => `Не удалось прочитать, пропущены: ${titles}`,
  exportWithoutPdf: (titles: string) => `Экспортированы без PDF (копия без потерь включена): ${titles}`,
  exportEmpty: 'Нет заметок для экспорта.',
  exportFailedTitle: 'Не удалось выполнить экспорт',
  importDoneTitle: 'Импорт завершён',
  importDone: (imported: number, unchanged: number) => {
    const added = `Импортировано: ${imported} ${plural(imported, 'заметка', 'заметки', 'заметок')}.`;
    return unchanged ? `${added} Уже были в библиотеке: ${unchanged}.` : added;
  },
  importFailedList: (titles: string) => `Не удалось импортировать: ${titles}`,
  importFailedTitle: 'Не удалось выполнить импорт',
  archiveUnsafe: 'Файл содержит небезопасные пути, поэтому ничего не импортировано.',
  archiveTooLarge: 'Файл слишком большой для импорта.',
  archiveEmpty: 'В этом файле нет заметок OpenNotes.',
  archiveMalformed: 'Файл повреждён или не является экспортом OpenNotes.',
  notEnoughSpace: 'На устройстве недостаточно свободного места.',
  exportPdf: "Экспорт в PDF",
  exportPagesTitle: "Экспорт страниц",
  exportPages: "Экспорт страниц…",
  exportConfirm: "Экспортировать",
  exportPagesHint: (count: number) => `Страницы 1–${count}, например 1, 3-5`,
  pdfReady: "PDF готов",
  exportingPdf: "Экспорт PDF",
  finishingStep: "Завершение этого шага",
  pagesProgress: (done: number, total: number) => `${done} из ${total} стр.`,
  pagesInExport: (count: number) => `Страниц в экспорте: ${count}`,
  stalled: (seconds: number) => `Нет нового прогресса уже ${seconds} с. Экспорт не изменяет исходную заметку.`,
  stages: {
    saving: "Сохранение заметки",
    reading: "Чтение рукописного текста и изображений",
    checking: "Поиск рукописного текста и изображений",
    preparingMarked: "Подготовка размеченных страниц",
    copyingOriginal: "Копирование исходного PDF",
    writingFull: "Запись полного PDF",
    addingNotes: "Добавление заметок на размеченные страницы",
    renderingPdf: "Отрисовка страниц PDF",
    preparingPages: "Подготовка страниц заметки",
    preparingAnnotations: "Подготовка существующих аннотаций PDF",
    rendering: "Отрисовка страниц",
    combining: "Объединение страниц PDF",
    sharing: "Открытие меню «Поделиться»",
  },
  /** Importing PDFs (one or many, or a .zip of PDFs) from the library's + menu. */
  pdfImport: {
    skipped: (count: number) => `Пропущено файлов, которые не являются PDF: ${count}.`,
    noPdfs: 'В этом файле .zip нет PDF.',
    fileProblem: (name: string, reason: string) => `«${name}»: ${reason}`,
  },
};
