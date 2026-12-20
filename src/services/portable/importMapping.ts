// Where imported folders and notes land in the current library. Pure: loads
// under `node --test`.
import type { FolderMetadata, NoteMetadata } from '../../types/note';
import type { Catalog } from '../catalogStore.ts';
import type { LibraryFolderRecord } from './libraryArchive.ts';

/**
 * Restores the archive's folder tree. A live folder with the same id is reused
 * (re-importing a backup merges into it). An id the library has never used is
 * kept, so a restore onto a new device is exact. Otherwise a new id is made.
 * Folders reconstructed from paths ("path:" ids) reuse a live folder with the
 * same name under the same parent.
 */
export function mapImportFolders(
  catalog: Catalog, records: LibraryFolderRecord[], newId: () => string,
): { create: FolderMetadata[]; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  const create: FolderMetadata[] = [];
  const used = new Set(catalog.folders.map(folder => folder.id));
  const live = catalog.folders.filter(folder => !folder.trashedAt);
  const byId = new Map(records.map(record => [record.id, record]));
  const resolving = new Set<string>();

  const resolve = (record: LibraryFolderRecord): string => {
    const known = idMap.get(record.id);
    if (known) return known;
    // A parent cycle in a damaged archive is cut at the folder that closes it.
    resolving.add(record.id);
    const parentRecord = record.parentId && !resolving.has(record.parentId) ? byId.get(record.parentId) : undefined;
    const parentId = parentRecord ? resolve(parentRecord) : null;
    resolving.delete(record.id);
    let target: string;
    if (record.id.startsWith('path:')) {
      const match = live.find(folder => folder.name === record.name && folder.parentId === parentId) ??
        create.find(folder => folder.name === record.name && folder.parentId === parentId);
      target = match ? match.id : newId();
      if (!match) create.push({ ...record, id: target, parentId });
    } else if (live.some(folder => folder.id === record.id)) {
      target = record.id;
    } else {
      target = used.has(record.id) ? newId() : record.id;
      create.push({ ...record, id: target, parentId });
    }
    used.add(target);
    idMap.set(record.id, target);
    return target;
  };
  for (const record of records) resolve(record);
  return { create, idMap };
}

export type NoteIdDecision = { kind: 'skip'; existingId: string } | { kind: 'import'; id: string };

/**
 * An identical note (same id and same last change) already in the library is
 * skipped, so importing the same archive twice never duplicates. A note whose
 * id is in use, in Trash or deliberately deleted arrives as a new copy.
 */
export function decideNoteId(catalog: Catalog, incoming: NoteMetadata, reserved: Set<string>, newId: () => string): NoteIdDecision {
  const existing = catalog.notes.find(note => note.id === incoming.id);
  if (existing && !existing.trashedAt && existing.updatedAt === incoming.updatedAt) {
    return { kind: 'skip', existingId: existing.id };
  }
  const taken = !!existing || reserved.has(incoming.id) || Object.hasOwn(catalog.deletedNoteIds, incoming.id);
  const id = taken ? newId() : incoming.id;
  reserved.add(id);
  return { kind: 'import', id };
}
