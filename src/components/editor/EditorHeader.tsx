import { NotebookTools } from '../../notebookTools/NotebookTools';
import React, { memo, useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import type { AutosaveStatus } from '../../hooks/useAutosave';
import { t } from '../../i18n';
import { NoteTabStrip as TabStrip, type NoteTabActions } from '../../editorTabs/NoteTabStrip';
import { PreferencesSheet } from '../ui/PreferencesSheet';
import type { NoteLineSpacingControl, NotePageSizeControl } from '../settings/PagesPaperSection';
import { GoToPagePopover, type PopoverAnchor } from './GoToPagePopover';
import { zoomPercent } from '../../utils/zoomLock';

export const EDITOR_HEADER_BAR_HEIGHT = 44;
// The header re-renders with every page change; the strip only when its own inputs change.
const NoteTabStrip = memo(TabStrip);
/** Below this bar width the tab strip collapses into a tab switcher menu. */
const TAB_STRIP_MIN_BAR_WIDTH = 700;

export interface EditorHeaderProps {
  noteId: string;
  /** Shows the annotation visibility control in the notebook menu. */
  isPdf?: boolean;
  /** The pane's width, so the first render already picks tabs or the switcher. */
  paneWidth: number;
  /** Undefined while the note's metadata is loading. */
  title?: string;
  status: AutosaveStatus;
  currentPage: number;
  pageCount: number;
  isExporting: boolean;
  isPageSidebarOpen: boolean;
  onBack: () => void;
  onRename: () => void;
  onTogglePageSidebar: () => void;
  onExport: () => void;
  /** Animated jump to a page (closes other page UI). */
  onJumpToPage: (pageIndex: number) => void;
  /** Immediate jump while scrubbing; must not change React state. */
  onScrubToPage: (pageIndex: number) => void;
  /** Present for the primary pane: shows note tabs instead of the title. */
  tabs?: NoteTabActions;
  noteLineSpacing?: NoteLineSpacingControl;
  notePageSize?: NotePageSizeControl;
  /** Locked zoom for this note; ratio is the locked scale relative to fit-to-width. */
  zoomLock?: { locked: boolean; ratio: number | null; onToggle: () => void };
  onSplit?: () => void;
  closePane?: boolean;
  /** Opens find in this note. */
  onFind: () => void;
  findOpen: boolean;
}

export function EditorHeader(props: EditorHeaderProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(props.paneWidth);
  // Menus opened from the header keep their state here, so opening one
  // re-renders only the header rather than the whole note screen.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pageAnchor, setPageAnchor] = useState<PopoverAnchor | null>(null);
  const pagePill = useRef<View>(null);
  const compact = barWidth < TAB_STRIP_MIN_BAR_WIDTH;
  const { noteId, title, status, currentPage, pageCount, closePane = false } = props;
  const latestRename = useRef(props.onRename);
  latestRename.current = props.onRename;
  const rename = useCallback(() => latestRename.current(), []);

  const openGoToPage = () => {
    const pill = pagePill.current;
    if (!pill) return;
    pill.measureInWindow((x, y, width, height) => setPageAnchor({ x, y, width, height }));
  };

  return (
    <View style={[styles.host, { paddingTop: insets.top, backgroundColor: theme.colors.background, borderBottomColor: theme.colors.divider }]}>
      <View style={[styles.bar, { height: EDITOR_HEADER_BAR_HEIGHT }]} onLayout={event => setBarWidth(event.nativeEvent.layout.width)}>
        <Pressable testID="editor-back" accessibilityRole="button"
          accessibilityLabel={closePane ? t.editor.closeSplit : t.library.backLabel}
          onPress={props.onBack} hitSlop={10}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
          <Ionicons name={closePane ? 'close' : 'chevron-back'} size={24} color={theme.colors.accent} />
        </Pressable>

        <View style={styles.center}>
          {props.tabs
            ? <NoteTabStrip activeId={noteId} activeTitle={title ?? ''} compact={compact} onRename={rename} actions={props.tabs} />
            : <Pressable testID="editor-title" accessibilityRole="button" accessibilityHint={t.tabs.renameHint}
              onPress={props.onRename} hitSlop={6} style={({ pressed }) => [styles.title, pressed && styles.pressed]}>
              <Text style={[typography.headline, { color: theme.colors.text }]} numberOfLines={1}>{title === undefined ? '' : title || t.common.untitled}</Text>
            </Pressable>}
        </View>

        <View ref={pagePill} collapsable={false}>
          <Pressable testID="editor-page-indicator" accessibilityRole="button"
            accessibilityLabel={t.pageNav.indicatorA11y(currentPage + 1, pageCount)}
            onPress={openGoToPage} hitSlop={6}
            style={({ pressed }) => [styles.pagePill, { backgroundColor: theme.colors.surfaceMuted }, pressed && styles.pressed]}>
            <Text style={[styles.pageText, { color: theme.colors.text }]} numberOfLines={1}>
              {t.pageNav.short(currentPage + 1, pageCount)}
            </Text>
          </Pressable>
        </View>
        {status === 'error' ? <Text testID="editor-save-error" numberOfLines={1}
          style={[styles.errorText, { color: theme.colors.destructive }]}>{t.editor.statusError}</Text> : null}

        <View style={styles.rightActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={t.search.findA11y}
            accessibilityState={{ selected: props.findOpen }} testID="editor-search" onPress={props.onFind} hitSlop={8}
            style={({ pressed }) => [styles.iconButton, props.findOpen && { backgroundColor: theme.colors.accentMuted }, pressed && styles.pressed]}>
            <Ionicons name="search" size={21} color={theme.colors.accent} />
          </Pressable>
          <NotebookTools key={noteId} scope={noteId} isPdf={props.isPdf ?? false} dark={theme.isDark} color={theme.colors.accent} />
          {props.onSplit && <Pressable accessibilityRole="button" accessibilityLabel={t.editor.openSplit}
            testID="editor-open-split" onPress={props.onSplit} hitSlop={8}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
            <Ionicons name="copy-outline" size={21} color={theme.colors.accent} />
          </Pressable>}
          {props.zoomLock ? <Pressable testID="editor-zoom-lock" accessibilityRole="switch"
            // A switch reports only on/off as its value, so the locked zoom goes in the label.
            accessibilityLabel={props.zoomLock.locked && props.zoomLock.ratio !== null
              ? `${t.zoomLock.label}, ${t.zoomLock.lockedAt(zoomPercent(props.zoomLock.ratio))}` : t.zoomLock.label}
            accessibilityState={{ checked: props.zoomLock.locked }}
            accessibilityHint={props.zoomLock.locked ? t.zoomLock.unlockHint : t.zoomLock.lockHint}
            onPress={props.zoomLock.onToggle} hitSlop={8}
            style={({ pressed }) => [styles.iconButton, props.zoomLock?.locked && [styles.lockedZoom, { backgroundColor: theme.colors.accentMuted }],
              pressed && styles.pressed]}>
            <Ionicons name={props.zoomLock.locked ? 'lock-closed' : 'lock-open-outline'} size={18} color={theme.colors.accent} />
            {props.zoomLock.locked && props.zoomLock.ratio !== null && !compact
              ? <Text style={[styles.lockText, { color: theme.colors.accent }]}>{zoomPercent(props.zoomLock.ratio)}</Text> : null}
          </Pressable> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t.preferences.title}
            testID="editor-preferences" onPress={() => setSettingsOpen(true)} hitSlop={8}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
            <Ionicons name="settings-outline" size={21} color={theme.colors.accent} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t.editor.pagesA11y}
            accessibilityState={{ selected: props.isPageSidebarOpen }} onPress={props.onTogglePageSidebar} hitSlop={8}
            style={({ pressed }) => [styles.iconButton, props.isPageSidebarOpen && { backgroundColor: theme.colors.accentMuted }, pressed && styles.pressed]}>
            <Ionicons name="albums-outline" size={21} color={theme.colors.accent} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t.portable.exportPdf} testID="editor-export-pdf" onPress={props.onExport}
            disabled={props.isExporting} hitSlop={8}
            style={({ pressed }) => [styles.iconButton, (pressed || props.isExporting) && styles.pressed]}>
            <Ionicons name={props.isExporting ? 'hourglass-outline' : 'share-outline'} size={21} color={theme.colors.accent} />
          </Pressable>
        </View>
      </View>

      {/* Mounted only while open: closed menus cost nothing on header re-renders. */}
      {pageAnchor ? <GoToPagePopover anchor={pageAnchor} currentPage={currentPage} pageCount={pageCount}
        onJump={props.onJumpToPage} onScrub={props.onScrubToPage} onClose={() => setPageAnchor(null)} /> : null}
      {settingsOpen ? <PreferencesSheet visible onClose={() => setSettingsOpen(false)} noteLineSpacing={props.noteLineSpacing} notePageSize={props.notePageSize} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { borderBottomWidth: StyleSheet.hairlineWidth },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, gap: spacing.xs },
  center: { flex: 1, height: '100%', justifyContent: 'center', minWidth: 0 },
  title: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  rightActions: { alignItems: 'center', flexDirection: 'row', justifyContent: 'flex-end' },
  iconButton: { alignItems: 'center', borderRadius: radius.sm, height: 36, justifyContent: 'center', width: 36 },
  pagePill: { height: 28, minWidth: 52, paddingHorizontal: spacing.sm, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  pageText: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  errorText: { fontSize: 12, fontWeight: '600', maxWidth: 110 },
  lockedZoom: { flexDirection: 'row', gap: 3, width: undefined, minWidth: 36, paddingHorizontal: spacing.xs },
  lockText: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.5 },
});
