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
 *
 * Top-level records go under `rootParentId` (the library root by default; the
 * open folder when importing a .zip of PDFs into it).
 */
export function mapImportFolders(
  catalog: Catalog, records: LibraryFolderRecord[], newId: () => string, rootParentId: string | null = null,
): { create: FolderMetadata[]; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  const create: FolderMetadata[] = [];
  const used = new Set(catalog.folders.map(folder => folder.id));
  const liveIds = new Set(catalog.folders.filter(folder => !folder.trashedAt).map(folder => folder.id));
  /** "<parentId>\n<name>" -> folder id, for folders rebuilt from paths. */
  const named = new Map(catalog.folders.filter(folder => !folder.trashedAt)
    .map(folder => [`${folder.parentId}\n${folder.name}`, folder.id]));
  const byId = new Map(records.map(record => [record.id, record]));

  const assign = (record: LibraryFolderRecord, parentId: string | null): void => {
    let target: string;
    if (record.id.startsWith('path:')) {
      const slot = `${parentId}\n${record.name}`;
      const match = named.get(slot);
      target = match ?? newId();
      if (!match) {
        create.push({ ...record, id: target, parentId });
        named.set(slot, target);
      }
    } else if (liveIds.has(record.id)) {
      target = record.id;
    } else {
      target = used.has(record.id) ? newId() : record.id;
      create.push({ ...record, id: target, parentId });
    }
    used.add(target);
    idMap.set(record.id, target);
  };

  // Iterative, so a damaged archive with a very deep chain cannot overflow the stack.
  const resolve = (record: LibraryFolderRecord): void => {
    const chain: LibraryFolderRecord[] = [];
    const onChain = new Set<string>();
    let current: LibraryFolderRecord | undefined = record;
    while (current && !idMap.has(current.id) && !onChain.has(current.id)) {
      chain.push(current);
      onChain.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    // A parent cycle in a damaged archive is cut at the folder that closes it.
    let parentId = current && idMap.has(current.id) ? idMap.get(current.id)! : rootParentId;
    for (let index = chain.length - 1; index >= 0; index--) {
      assign(chain[index], parentId);
      parentId = idMap.get(chain[index].id)!;
    }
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
const notesById = new WeakMap<NoteMetadata[], Map<string, NoteMetadata>>();

export function decideNoteId(catalog: Catalog, incoming: NoteMetadata, reserved: Set<string>, newId: () => string): NoteIdDecision {
  let byId = notesById.get(catalog.notes);
  if (!byId) {
    byId = new Map(catalog.notes.map(note => [note.id, note]));
    notesById.set(catalog.notes, byId);
  }
  const existing = byId.get(incoming.id);
  if (existing && !existing.trashedAt && existing.updatedAt === incoming.updatedAt) {
    return { kind: 'skip', existingId: existing.id };
  }
  const taken = !!existing || reserved.has(incoming.id) || Object.hasOwn(catalog.deletedNoteIds, incoming.id);
  const id = taken ? newId() : incoming.id;
  reserved.add(id);
  return { kind: 'import', id };
}
