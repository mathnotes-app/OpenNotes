import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { folderContentsText } from '../utils/folderText';
import type { TrashEntry } from '../services/folderTree';

export type TrashItem = TrashEntry;

function contentsLine(item: TrashItem): string | null {
  if (!item.folder) return null;
  return folderContentsText(item.noteCount ?? 0, item.folderCount ?? 0);
}
export function Trash({ items, close, change, dark }: {
  items: TrashItem[]; close: () => void; dark: boolean;
  change: (item: TrashItem, purge: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const ink = dark ? '#FAFAFA' : '#191922';
  const accent = dark ? '#83BAFF' : '#2158BD';
  async function run(item: TrashItem, purge: boolean) {
    setBusy(true);
    try { await change(item, purge); }
    catch { Alert.alert('Could not update Trash', 'Please try again.'); }
    finally { setBusy(false); }
  }
  return <Modal transparent animationType="fade" onRequestClose={close}>
    <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#0006' }}>
      <View style={{ backgroundColor: dark ? '#242428' : 'white', borderRadius: 20, padding: 20,
        alignSelf: 'center', maxWidth: 500, width: '100%', maxHeight: '80%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <Text style={{ flex: 1, color: ink, fontWeight: '600', fontSize: 22 }}>Trash</Text>
          <Pressable onPress={close} hitSlop={10}><Text style={{ color: accent }}>Done</Text></Pressable>
        </View>
        <ScrollView>
          {!items.length && <Text style={{ color: ink, paddingVertical: 20 }}>Trash is empty.</Text>}
          {items.map(item => <View key={String(item.folder) + item.id} style={{ paddingVertical: 14, borderTopWidth: 1, borderColor: '#8884' }}>
            <Text numberOfLines={2} style={{ color: ink, fontWeight: '500' }}>{item.folder ? 'Folder · ' : ''}{item.title}</Text>
            {contentsLine(item) ? <Text style={{ color: ink, opacity: 0.6, marginTop: 3 }}>{contentsLine(item)}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 26, marginTop: 12 }}>
              <Pressable testID={`trash-restore-${item.title}`} disabled={busy} onPress={() => void run(item, false)} hitSlop={6}><Text style={{ color: accent }}>Restore</Text></Pressable>
              <Pressable testID={`trash-delete-${item.title}`} disabled={busy} hitSlop={6} onPress={() => Alert.alert('Delete permanently?',
                item.folder ? 'The folder and its remaining contents cannot be recovered.' : item.title, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => void run(item, true) },
                ])}><Text style={{ color: '#DC414C' }}>Delete permanently</Text></Pressable>
            </View>
          </View>)}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}
