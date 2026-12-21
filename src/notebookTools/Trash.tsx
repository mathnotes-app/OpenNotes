import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { radius } from '../theme/spacing';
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

export function Trash({ items, close, change }: {
  items: TrashEntry[]; close: () => void;
  change: (item: TrashEntry, purge: boolean) => Promise<void>;
}) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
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
    <View style={[styles.scrim, { backgroundColor: colors.overlayScrim }]}>
      <View accessibilityViewIsModal style={[styles.card, { backgroundColor: colors.surfaceElevated }]}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{t.pageTrash.title}</Text>
          <Pressable testID="trash-done" accessibilityRole="button" onPress={close} hitSlop={10}>
            <Text style={[styles.action, { color: colors.accent }]}>{t.preferences.done}</Text>
          </Pressable>
        </View>
        <ScrollView>
          {!items.length && <Text style={[styles.empty, { color: colors.textSecondary }]}>{t.pageTrash.empty}</Text>}
          {items.map(item => <View key={(item.page ? 'page' : String(item.folder)) + item.id}
            style={[styles.item, { borderColor: colors.divider }]}>
            <Text numberOfLines={2} style={[styles.itemTitle, { color: colors.text }]}>{titleLine(item)}</Text>
            {detailLine(item) ? <Text style={[styles.detail, { color: colors.textSecondary }]}>{detailLine(item)}</Text> : null}
            <View style={styles.actions}>
              <Pressable testID={`trash-restore-${testKey(item)}`} accessibilityRole="button"
                accessibilityHint={titleLine(item)} disabled={busy}
                onPress={() => confirmRestore(item, () => void run(item, false))} hitSlop={6}>
                <Text style={[styles.action, { color: colors.accent }]}>{t.pageTrash.restore}</Text>
              </Pressable>
              <Pressable testID={`trash-delete-${testKey(item)}`} accessibilityRole="button"
                accessibilityHint={titleLine(item)} disabled={busy} hitSlop={6}
                onPress={() => Alert.alert(t.pageTrash.deletePermanentlyTitle, deleteMessage(item), [
                  { text: t.common.cancel, style: 'cancel' },
                  { text: t.common.delete, style: 'destructive', onPress: () => void run(item, true) },
                ])}>
                <Text style={[styles.action, { color: colors.destructive }]}>{t.pageTrash.deletePermanently}</Text>
              </Pressable>
            </View>
          </View>)}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', padding: 20 },
  card: { borderRadius: radius.xl, padding: 20, alignSelf: 'center', maxWidth: 500, width: '100%', maxHeight: '80%' },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  title: { flex: 1, fontWeight: '600', fontSize: 22 },
  empty: { paddingVertical: 20 },
  item: { paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth },
  itemTitle: { fontWeight: '500' },
  detail: { marginTop: 3 },
  actions: { flexDirection: 'row', gap: 26, marginTop: 12 },
  action: { fontSize: 16 },
});
