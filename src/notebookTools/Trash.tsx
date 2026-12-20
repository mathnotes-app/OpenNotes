import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { folderContentsText } from '../utils/folderText';
import type { TrashEntry } from '../services/folderTree';
import { t } from '../i18n';

function titleLine(item: TrashEntry): string {
  if (item.page) return t.pageTrash.pageOf(item.page.pageNumber, item.title);
  return item.folder ? `${t.pageTrash.folderPrefix} · ${item.title}` : item.title;
}

function detailLine(item: TrashEntry): string | null {
  if (item.folder) return folderContentsText(item.noteCount ?? 0, item.folderCount ?? 0);
  if (item.page?.note === 'trash') return t.pageTrash.noteAlsoInTrash;
  if (item.page?.note === 'gone') return t.pageTrash.noteGone;
  if (item.trashedPageCount) return t.pageTrash.deletedPages(item.trashedPageCount);
  return null;
}

function testKey(item: TrashEntry): string {
  return item.page ? `page-${item.title}-${item.page.pageNumber}` : item.title;
}

function deleteMessage(item: TrashEntry): string {
  if (item.folder) return t.pageTrash.folderDeleteBody;
  if (item.page) return t.pageTrash.pageDeleteBody(titleLine(item));
  return item.trashedPageCount ? t.pageTrash.noteDeleteWithPages(item.title, item.trashedPageCount) : item.title;
}

/** Restoring a page whose note is in Trash brings the note back too; say so first. */
function confirmRestore(item: TrashEntry, restore: () => void): void {
  const prompt = item.page?.note === 'trash'
    ? [t.pageTrash.restoreNoteTitle, t.pageTrash.restoreNoteBody(item.title)]
    : item.page?.note === 'gone'
      ? [t.pageTrash.restoreAsNoteTitle, t.pageTrash.restoreAsNoteBody(item.title)]
      : null;
  if (!prompt) {
    restore();
    return;
  }
  Alert.alert(prompt[0], prompt[1], [
    { text: t.common.cancel, style: 'cancel' },
    { text: t.pageTrash.restore, onPress: restore },
  ]);
}

export function Trash({ items, close, change, dark }: {
  items: TrashEntry[]; close: () => void; dark: boolean;
  change: (item: TrashEntry, purge: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const ink = dark ? '#FAFAFA' : '#191922';
  const accent = dark ? '#83BAFF' : '#2158BD';
  const destructive = dark ? '#FF6B73' : '#DC414C';
  async function run(item: TrashEntry, purge: boolean) {
    setBusy(true);
    try { await change(item, purge); }
    catch (error) {
      console.warn('[Trash] update failed', error);
      Alert.alert(t.pageTrash.updateFailed, error instanceof Error ? error.message : t.common.pleaseTryAgain);
    }
    finally { setBusy(false); }
  }
  return <Modal transparent animationType="fade" onRequestClose={close}>
    <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#0006' }}>
      <View accessibilityViewIsModal style={{ backgroundColor: dark ? '#242428' : 'white', borderRadius: 20, padding: 20,
        alignSelf: 'center', maxWidth: 500, width: '100%', maxHeight: '80%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <Text accessibilityRole="header" style={{ flex: 1, color: ink, fontWeight: '600', fontSize: 22 }}>{t.pageTrash.title}</Text>
          <Pressable testID="trash-done" accessibilityRole="button" onPress={close} hitSlop={10}>
            <Text style={{ color: accent }}>{t.preferences.done}</Text>
          </Pressable>
        </View>
        <ScrollView>
          {!items.length && <Text style={{ color: ink, paddingVertical: 20 }}>{t.pageTrash.empty}</Text>}
          {items.map(item => <View key={(item.page ? 'page' : String(item.folder)) + item.id}
            style={{ paddingVertical: 14, borderTopWidth: 1, borderColor: '#8884' }}>
            <Text numberOfLines={2} style={{ color: ink, fontWeight: '500' }}>{titleLine(item)}</Text>
            {detailLine(item) ? <Text style={{ color: ink, opacity: 0.6, marginTop: 3 }}>{detailLine(item)}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 26, marginTop: 12 }}>
              <Pressable testID={`trash-restore-${testKey(item)}`} accessibilityRole="button"
                accessibilityHint={titleLine(item)} disabled={busy}
                onPress={() => confirmRestore(item, () => void run(item, false))} hitSlop={6}>
                <Text style={{ color: accent }}>{t.pageTrash.restore}</Text>
              </Pressable>
              <Pressable testID={`trash-delete-${testKey(item)}`} accessibilityRole="button"
                accessibilityHint={titleLine(item)} disabled={busy} hitSlop={6}
                onPress={() => Alert.alert(t.pageTrash.deletePermanentlyTitle, deleteMessage(item), [
                  { text: t.common.cancel, style: 'cancel' },
                  { text: t.common.delete, style: 'destructive', onPress: () => void run(item, true) },
                ])}>
                <Text style={{ color: destructive }}>{t.pageTrash.deletePermanently}</Text>
              </Pressable>
            </View>
          </View>)}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}
