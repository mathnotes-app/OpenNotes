import { catalogStore } from './catalogEnv';
import { deleteNote, noteIO } from './notesRepo';
import type { TrashItem } from '../notebookTools/Trash';

export function trashNote(id: string) {
  return noteIO.enqueue(() => catalogStore.mutate(c => ({
    ...c, notes: c.notes.map(n => n.id === id ? { ...n, trashedAt: new Date().toISOString() } : n),
  })));
}

export async function listTrash(): Promise<TrashItem[]> {
  const c = await catalogStore.getCatalog();
  return [
    ...c.folders.filter(f => f.trashedAt).map(f => ({ id: f.id, title: f.name, folder: true })),
    ...c.notes.filter(n => n.trashedAt).map(n => ({ id: n.id, title: n.title, folder: false })),
  ];
}

export async function changeTrash(item: TrashItem, purge: boolean) {
  if (purge) {
    const c = await catalogStore.getCatalog();
    if (!item.folder) {
      if (c.notes.some(n => n.id === item.id && n.trashedAt)) await deleteNote(item.id);
      return;
    }
    const folder = c.folders.find(f => f.id === item.id && f.trashedAt);
    if (!folder) return;
    for (const n of c.notes) {
      if (n.folderId === item.id && n.trashedAt === folder.trashedAt) await deleteNote(n.id);
    }
  }
  await catalogStore.mutate(c => {
    const folder = c.folders.find(f => f.id === item.id);
    return {
      ...c,
      folders: !item.folder ? c.folders : purge ? c.folders.filter(f => f.id !== item.id)
        : c.folders.map(f => f.id === item.id ? { ...f, trashedAt: undefined } : f),
      notes: c.notes.map(n => {
        if (item.folder) {
          if (n.folderId !== item.id) return n;
          if (purge) return { ...n, folderId: null };
          return n.trashedAt === folder?.trashedAt ? { ...n, trashedAt: undefined } : n;
        }
        if (n.id !== item.id) return n;
        const visible = c.folders.some(f => f.id === n.folderId && !f.trashedAt);
        return { ...n, trashedAt: undefined, folderId: visible ? n.folderId : null };
      }),
    };
  });
}
