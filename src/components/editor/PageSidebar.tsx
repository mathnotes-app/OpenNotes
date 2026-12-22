import React, { useEffect, useRef } from 'react';
import {
  Pressable,
  FlatList,
  useWindowDimensions,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NotebookPage } from '@mathnotes/mobile-ink';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import type { NotePaper } from '../../utils/paperSpacing';
import { t } from '../../i18n';
import { PageThumbnailImage } from './PageThumbnailImage';

const SIDEBAR_WIDTH = 136;
const THUMBNAIL_WIDTH = 78;

/** Sidebar thumbnails take the note's page shape (Letter 102 tall, A4 110). */
function thumbnailHeight(pageWidth: number, pageHeight: number): number {
  return Math.min(160, Math.max(40, Math.round(THUMBNAIL_WIDTH * pageHeight / pageWidth)));
}

export interface PageSidebarProps {
  visible: boolean;
  pages: NotebookPage[];
  currentPage: number;
  topInset: number;
  bottomInset: number;
  onClose: () => void;
  /** Adds a page like the last one. */
  onAdd: () => void;
  /** Opens the choice of paper for the page to add. */
  onChooseAdd: () => void;
  /** Deletes the current page (moves it to Trash). */
  onDelete: () => void;
  onJumpToPage: (pageIndex: number) => void;
  /** The note's paper; keep it referentially stable. */
  paper: NotePaper;
  pdfUri?: string | null;
  pageWidth: number;
  pageHeight: number;
}

export function PageSidebar({
  visible,
  pages,
  currentPage,
  topInset,
  bottomInset,
  onClose,
  onJumpToPage,
  onAdd, onChooseAdd, onDelete,
  paper,
  pdfUri,
  pageWidth,
  pageHeight,
}: PageSidebarProps) {
  const theme = useTheme();
  const thumbHeight = thumbnailHeight(pageWidth, pageHeight);
  const scrollRef = useRef<FlatList<NotebookPage> | null>(null);
  const { height: windowHeight } = useWindowDimensions();

  useEffect(() => {
    if (!visible || pages.length === 0) return;
    const index = Math.max(0, Math.min(pages.length - 1, currentPage));
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollToIndex({ index, animated: false, viewOffset: spacing.md });
    });
    return () => cancelAnimationFrame(frame);
  }, [currentPage, pages.length, visible]);

  if (!visible) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.editor.closePageSidebarA11y}
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { top: topInset }]}
      />
      <View
        style={[
          styles.sidebar,
          {
            top: topInset,
            bottom: bottomInset,
            backgroundColor: theme.colors.toolbarBackground,
            borderColor: theme.colors.toolbarBorder,
            shadowColor: theme.colors.toolbarShadow,
          },
        ]}
      >
        <View style={styles.header}>
          <Text style={[typography.footnote, styles.headerText, { color: theme.colors.text }]}>
            {t.editor.pagesTitle}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.editor.closePagesA11y}
            hitSlop={8}
            onPress={onClose}
            style={({ pressed }) => [styles.closeButton, pressed && { opacity: 0.5 }]}
          >
            <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 10 }}>
          <View style={styles.addGroup}>
            <Pressable testID="page-sidebar-add" hitSlop={8} accessibilityRole="button" accessibilityLabel={t.editor.addPage}
              onPress={onAdd} onLongPress={onChooseAdd} delayLongPress={350}>
              <Ionicons name="add-circle-outline" size={24} color={theme.colors.accent} />
            </Pressable>
            <Pressable testID="page-sidebar-add-options" hitSlop={{ top: 12, bottom: 12, right: 12 }} accessibilityRole="button"
              accessibilityLabel={t.paper.choosePageType} onPress={onChooseAdd} style={styles.addOptions}>
              <Ionicons name="chevron-down" size={16} color={theme.colors.accent} />
            </Pressable>
          </View>
          <Pressable testID="page-sidebar-delete" hitSlop={8} accessibilityRole="button" accessibilityLabel={t.pageTrash.deletePageA11y(currentPage + 1)}
            accessibilityState={{ disabled: pages.length < 2 }} disabled={pages.length < 2} onPress={onDelete}>
            <Ionicons name="trash-outline" size={22} color={pages.length > 1 ? theme.colors.destructive : theme.colors.textTertiary} />
          </Pressable>
        </View>
        <FlatList
          ref={scrollRef}
          data={pages}
          extraData={currentPage}
          keyExtractor={page => page.id}
          initialScrollIndex={pages.length ? Math.max(0, Math.min(pages.length - 1, currentPage)) : undefined}
          initialNumToRender={Math.max(1, Math.ceil(windowHeight / (thumbHeight + spacing.md)))}
          maxToRenderPerBatch={2}
          windowSize={3}
          updateCellsBatchingPeriod={32}
          getItemLayout={(_, index) => ({index, length: thumbHeight,
            offset: spacing.md + index * (thumbHeight + spacing.md)})}
          ItemSeparatorComponent={PageSeparator}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.thumbList}
          renderItem={({ item: page, index }) => {
            const active = index === currentPage;
            return (
              <Pressable
                key={page.id}
                accessibilityRole="button"
                accessibilityLabel={t.editor.goToPageA11y(index + 1)}
                onPress={() => onJumpToPage(index)}
                style={({ pressed }) => [
                  styles.thumbButton,
                  pressed && { opacity: 0.72 },
                ]}
              >
                <View
                  style={[
                    styles.thumbnail,
                    { height: thumbHeight },
                    page.previewUri ? styles.thumbnailWithPreview : null,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: active ? theme.colors.accent : theme.colors.divider,
                    },
                    active && { shadowColor: theme.colors.accent },
                  ]}
                >
                  {!page.previewUri ? (
                    <>
                      <View style={[styles.fakeLine, { backgroundColor: theme.colors.divider }]} />
                      <View style={[styles.fakeLineShort, { backgroundColor: theme.colors.divider }]} />
                      <View style={[styles.fakeLine, { backgroundColor: theme.colors.divider }]} />
                    </>
                  ) : null}
                  <PageThumbnailImage page={page} pageIndex={index}
                    paper={paper} pdfUri={pdfUri} style={styles.previewImage} />
                  <Text
                    style={[
                      typography.caption,
                      styles.pageNumber,
                      page.previewUri && [
                        styles.pageNumberPill,
                        {
                          backgroundColor: theme.colors.toolbarBackground,
                          color: active ? theme.colors.accent : theme.colors.text,
                        },
                      ],
                      !page.previewUri && {
                        color: active ? theme.colors.accent : theme.colors.textSecondary,
                      },
                    ]}
                  >
                    {index + 1}
                  </Text>
                </View>
              </Pressable>
            );
          }}
        />
      </View>
    </View>
  );
}

function PageSeparator() {
  return <View style={{ height: spacing.md }} />;
}

const styles = StyleSheet.create({
  sidebar: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    elevation: 12,
    paddingBottom: spacing.md,
    position: 'absolute',
    right: 0,
    shadowOffset: { width: -4, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 16,
    width: SIDEBAR_WIDTH,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  headerText: {
    fontWeight: '600',
    letterSpacing: 0,
  },
  closeButton: {
    alignItems: 'center',
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  addGroup: { flexDirection: 'row', alignItems: 'center' },
  addOptions: { height: 24, justifyContent: 'center', paddingLeft: spacing.sm, paddingRight: spacing.xs },
  thumbList: {
    alignItems: 'center',
    paddingBottom: spacing.xl,
    paddingTop: spacing.md,
  },
  thumbButton: {
    alignItems: 'center',
  },
  thumbnail: {
    borderRadius: radius.sm,
    borderWidth: 1.5,
    overflow: 'hidden',
    padding: spacing.sm,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 0,
    width: THUMBNAIL_WIDTH,
  },
  thumbnailWithPreview: {
    padding: 0,
  },
  previewImage: {
    height: '100%',
    width: '100%',
  },
  fakeLine: {
    borderRadius: radius.pill,
    height: 3,
    marginBottom: spacing.xs,
    opacity: 0.62,
    width: '100%',
  },
  fakeLineShort: {
    borderRadius: radius.pill,
    height: 3,
    marginBottom: spacing.xs,
    opacity: 0.45,
    width: '68%',
  },
  pageNumber: {
    bottom: spacing.xs,
    fontWeight: '600',
    letterSpacing: 0,
    position: 'absolute',
    right: spacing.xs,
  },
  pageNumberPill: {
    borderRadius: radius.pill,
    overflow: 'hidden',
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
});
