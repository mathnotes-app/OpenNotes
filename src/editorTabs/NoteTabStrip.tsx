import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../hooks/useTheme';
import { t } from '../i18n';
import { radius, spacing } from '../theme/spacing';
import { useNoteTabs } from './noteTabsStore';
import { TabSwitcherMenu } from './TabSwitcherMenu';
import { useCloseThen } from '../components/ui/Sheet';

export interface NoteTabActions {
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
}

export interface OpenNoteTab {
  id: string;
  title: string;
  active: boolean;
}

/**
 * Open tabs with display titles. The active note's loaded title wins over the
 * catalog's; while it loads (empty title) the catalog title is shown.
 */
export function useOpenNoteTabs(activeId: string, activeTitle: string): OpenNoteTab[] {
  const { tabs, titles } = useNoteTabs();
  const list = tabs.some(tab => tab.id === activeId) ? tabs : [...tabs, { id: activeId, lastActiveAt: 0 }];
  return list.map(tab => ({
    id: tab.id,
    active: tab.id === activeId,
    title: (tab.id === activeId && activeTitle) || titles.get(tab.id) || t.common.untitled,
  }));
}

export function NoteTabStrip({ activeId, activeTitle, compact, onRename, actions }: {
  activeId: string; activeTitle: string; compact: boolean; onRename: () => void; actions: NoteTabActions;
}) {
  const tabs = useOpenNoteTabs(activeId, activeTitle);
  return compact
    ? <CompactSwitcher tabs={tabs} onRename={onRename} actions={actions} />
    : <ScrollingTabs tabs={tabs} onRename={onRename} actions={actions} />;
}

function ScrollingTabs({ tabs, onRename, actions }: { tabs: OpenNoteTab[]; onRename: () => void; actions: NoteTabActions }) {
  const theme = useTheme();
  const scrollRef = useRef<ScrollView>(null);
  const layouts = useRef(new Map<string, LayoutRectangle>());
  const [viewportWidth, setViewportWidth] = useState(0);
  const activeId = tabs.find(tab => tab.active)?.id;
  const canClose = tabs.length > 1;

  const revealActive = () => {
    const frame = activeId ? layouts.current.get(activeId) : undefined;
    if (!frame || !viewportWidth) return;
    const x = Math.max(0, frame.x + frame.width / 2 - viewportWidth / 2);
    scrollRef.current?.scrollTo({ x, animated: false });
  };
  useEffect(revealActive, [activeId, viewportWidth]);

  return <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false} style={styles.strip}
    accessibilityRole="tablist" accessibilityLabel={t.tabs.openNotes} testID="note-tab-strip"
    contentContainerStyle={styles.stripContent} keyboardShouldPersistTaps="handled"
    onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}>
    {tabs.map(tab => <View key={tab.id}
      onLayout={event => {
        layouts.current.set(tab.id, event.nativeEvent.layout);
        if (tab.active) revealActive();
      }}
      style={[styles.tab, {
        backgroundColor: tab.active ? theme.colors.surface : 'transparent',
        borderColor: tab.active ? theme.colors.divider : 'transparent',
      }]}>
      <Pressable testID={`note-tab-${tab.id}`} accessibilityRole="tab" accessibilityState={{ selected: tab.active }}
        accessibilityLabel={tab.title} accessibilityHint={tab.active ? t.tabs.renameHint : undefined}
        onPress={() => (tab.active ? onRename() : actions.onSelect(tab.id))}
        style={({ pressed }) => [styles.tabLabel, pressed && styles.pressed]}>
        <Text numberOfLines={1} style={[styles.tabText, {
          color: tab.active ? theme.colors.text : theme.colors.textSecondary,
          fontWeight: tab.active ? '600' : '500',
        }]}>{tab.title}</Text>
      </Pressable>
      {canClose ? <Pressable testID={`note-tab-close-${tab.id}`} accessibilityRole="button"
        accessibilityLabel={t.tabs.closeTab(tab.title)} hitSlop={6} onPress={() => actions.onClose(tab.id)}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
        <Ionicons name="close" size={14} color={theme.colors.textSecondary} />
      </Pressable> : null}
    </View>)}
  </ScrollView>;
}

function CompactSwitcher({ tabs, onRename, actions }: { tabs: OpenNoteTab[]; onRename: () => void; actions: NoteTabActions }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { closeThen, onDismiss } = useCloseThen(close);
  const count = tabs.length;
  const activeTitle = tabs.find(tab => tab.active)?.title ?? t.common.untitled;
  return <>
    <Pressable testID="note-tab-switcher" accessibilityRole="button"
      accessibilityLabel={t.tabs.switcherA11y(activeTitle, count)}
      onPress={() => setOpen(true)} hitSlop={6}
      style={({ pressed }) => [styles.switcher, pressed && styles.pressed]}>
      <Text numberOfLines={1} style={[styles.switcherText, { color: theme.colors.text }]}>{activeTitle}</Text>
      {count > 1 ? <View style={[styles.badge, { backgroundColor: theme.colors.accentMuted }]}>
        <Text style={[styles.badgeText, { color: theme.colors.accent }]}>{count}</Text>
      </View> : null}
      <Ionicons name="chevron-down" size={14} color={theme.colors.textSecondary} />
    </Pressable>
    <TabSwitcherMenu visible={open} tabs={tabs} onClose={close} onDismiss={onDismiss}
      onRename={() => closeThen(onRename)}
      onSelect={id => closeThen(() => actions.onSelect(id))}
      onCloseTab={actions.onClose} />
  </>;
}

const styles = StyleSheet.create({
  strip: { flex: 1, flexGrow: 1 },
  stripContent: { alignItems: 'center', gap: 2, paddingHorizontal: spacing.xs },
  tab: {
    flexDirection: 'row', alignItems: 'center', height: 32, borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth, maxWidth: 220, minWidth: 72,
  },
  tabLabel: { flexShrink: 1, height: '100%', justifyContent: 'center', paddingLeft: spacing.md, paddingRight: spacing.sm },
  tabText: { fontSize: 14 },
  close: { width: 24, height: 24, marginRight: spacing.xs, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  pressed: { opacity: 0.5 },
  switcher: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, height: '100%', paddingHorizontal: spacing.xs },
  switcherText: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeText: { fontSize: 12, fontWeight: '700' },
});
