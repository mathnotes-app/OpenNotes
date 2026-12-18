import { t } from '../i18n';

/** "3 notes, 1 folder" style summary; "Empty" when there is nothing inside. */
export function folderContentsText(notes: number, folders: number): string {
  const parts: string[] = [];
  if (notes > 0) parts.push(t.library.noteCount(notes));
  if (folders > 0) parts.push(t.library.folderCount(folders));
  return parts.length > 0 ? parts.join(t.library.listSeparator) : t.library.folderEmpty;
}
