import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from '../components/ui/Sheet';
import { useTheme } from '../hooks/useTheme';
import { t } from '../i18n';
import { radius, spacing } from '../theme/spacing';
import type { OpenNoteTab } from './NoteTabStrip';

/** The tab list for widths too narrow for a tab strip (iPhone, split panes). */
export function TabSwitcherMenu({ visible, tabs, onClose, onDismiss, onRename, onSelect, onCloseTab }: {
  visible: boolean; tabs: OpenNoteTab[]; onClose: () => void; onDismiss: () => void; onRename: () => void;
  onSelect: (id: string) => void; onCloseTab: (id: string) => void;
}) {
  const theme = useTheme();
  const canClose = tabs.length > 1;
  return <Sheet visible={visible} onClose={onClose} onDismiss={onDismiss}>
    <View style={styles.header}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>{t.tabs.openNotes}</Text>
      <Pressable accessibilityRole="button" testID="note-tab-rename" onPress={onRename} hitSlop={8}>
        <Text style={[styles.action, { color: theme.colors.accent }]}>{t.common.rename}</Text>
      </Pressable>
    </View>
    <ScrollView style={styles.list} bounces={false}>
      <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.divider }]}>
        {tabs.map((tab, index) => <View key={tab.id} style={[styles.row,
          index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.divider }]}>
          <Pressable testID={`note-tab-${tab.id}`} accessibilityRole="tab" accessibilityState={{ selected: tab.active }}
            accessibilityLabel={tab.title} onPress={() => (tab.active ? onClose() : onSelect(tab.id))}
            style={({ pressed }) => [styles.select, pressed && { opacity: 0.5 }]}>
            <Ionicons name={tab.active ? 'document-text' : 'document-text-outline'} size={18}
              color={tab.active ? theme.colors.accent : theme.colors.textSecondary} />
            <Text numberOfLines={1} style={[styles.rowText, { color: theme.colors.text, fontWeight: tab.active ? '600' : '400' }]}>
              {tab.title}
            </Text>
          </Pressable>
          {canClose ? <Pressable testID={`note-tab-close-${tab.id}`} accessibilityRole="button"
            accessibilityLabel={t.tabs.closeTab(tab.title)} hitSlop={8} onPress={() => onCloseTab(tab.id)}
            style={({ pressed }) => [styles.close, pressed && { opacity: 0.5 }]}>
            <Ionicons name="close-circle" size={20} color={theme.colors.textTertiary} />
          </Pressable> : null}
        </View>)}
      </View>
    </ScrollView>
  </Sheet>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  title: { fontSize: 20, fontWeight: '600' },
  action: { fontSize: 17, fontWeight: '600' },
  list: { flexShrink: 1 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 50 },
  select: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 50 },
  rowText: { flex: 1, fontSize: 16 },
  close: { paddingHorizontal: spacing.md, minHeight: 50, justifyContent: 'center' },
});
