import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  FlatList,
  useWindowDimensions,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { NotebookPage } from '@mathnotes/mobile-ink';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { t } from '../../i18n';
import { PageThumbnailImage } from './PageThumbnailImage';

const SIDEBAR_WIDTH = 136;
const THUMBNAIL_WIDTH = 78;
const THUMBNAIL_HEIGHT = 102;

export interface PageSidebarProps {
  visible: boolean;
  pages: NotebookPage[];
  currentPage: number;
  topInset: number;
  bottomInset: number;
  onClose: () => void;
  onExtract?: () => void;
  onJumpToPage: (pageIndex: number) => void;
  /** Long-press (or the VoiceOver action) on a thumbnail. */
  onDeletePage?: (pageIndex: number) => void;
  onAddPage?: () => void;
  backgroundType: string;
  pdfUri?: string | null;
}

function clampPageNumber(value: number, pageCount: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(pageCount, value));
}

export function PageSidebar({
  visible,
  pages,
  currentPage,
  topInset,
  bottomInset,
  onClose,
  onJumpToPage,
  onExtract,
  onDeletePage,
  onAddPage,
  backgroundType,
  pdfUri,
}: PageSidebarProps) {
  const theme = useTheme();
  const scrollRef = useRef<FlatList<NotebookPage> | null>(null);
  const { height: windowHeight } = useWindowDimensions();
  const pageCount = Math.max(1, pages.length);
  const [draftPage, setDraftPage] = useState(String(currentPage + 1));

  useEffect(() => {
    setDraftPage(String(currentPage + 1));
  }, [currentPage]);

  useEffect(() => {
    if (!visible || pages.length === 0) return;
    const index = Math.max(0, Math.min(pages.length - 1, currentPage));
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollToIndex({ index, animated: false, viewOffset: spacing.md });
    });
    return () => cancelAnimationFrame(frame);
  }, [currentPage, pages.length, visible]);

  const jumpToPageNumber = useCallback(
    (pageNumber: number) => {
      const nextPage = clampPageNumber(pageNumber, pageCount);
      setDraftPage(String(nextPage));
      Keyboard.dismiss();
      onJumpToPage(nextPage - 1);
    },
    [onJumpToPage, pageCount],
  );

  const submitDraft = useCallback(() => {
    const parsed = Number.parseInt(draftPage, 10);
    jumpToPageNumber(parsed);
  }, [draftPage, jumpToPageNumber]);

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

        <View style={styles.jumpRow}>
          <TextInput
            accessibilityLabel={t.editor.jumpToPageA11y}
            value={draftPage}
            keyboardType="number-pad"
            returnKeyType="done"
            selectTextOnFocus
            maxLength={String(pageCount).length}
            onChangeText={(value) => setDraftPage(value.replace(/[^0-9]/g, ''))}
            onBlur={submitDraft}
            onSubmitEditing={submitDraft}
            style={[
              typography.footnote,
              styles.jumpInput,
              {
                color: theme.colors.text,
                borderColor: theme.colors.divider,
                backgroundColor: theme.colors.surface,
              },
            ]}
          />
          <Text style={[typography.caption, styles.jumpTotal, { color: theme.colors.textSecondary }]}>
            / {pageCount}
          </Text>
        </View>

        <Pressable accessibilityRole="button" testID="extract-pdf-pages" disabled={!onExtract}
          onPress={onExtract} style={{ paddingVertical: spacing.sm, alignItems: 'center' }}>
          <Text style={[typography.footnote, { color: theme.colors.accent, opacity: onExtract ? 1 : 0.5 }]}>
            {t.editor.extractPages}
          </Text>
        </Pressable>
        <FlatList
          ref={scrollRef}
          data={pages}
          extraData={currentPage}
          keyExtractor={page => page.id}
          initialScrollIndex={pages.length ? Math.max(0, Math.min(pages.length - 1, currentPage)) : undefined}
          initialNumToRender={Math.max(1, Math.ceil(windowHeight / (THUMBNAIL_HEIGHT + spacing.md)))}
          maxToRenderPerBatch={2}
          windowSize={3}
          updateCellsBatchingPeriod={32}
          getItemLayout={(_, index) => ({index, length: THUMBNAIL_HEIGHT,
            offset: spacing.md + index * (THUMBNAIL_HEIGHT + spacing.md)})}
          ItemSeparatorComponent={PageSeparator}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.thumbList}
          ListFooterComponent={onAddPage ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t.editor.addPage} testID="add-page"
              onPress={onAddPage}
              style={({ pressed }) => [styles.addPage, { borderColor: theme.colors.divider }, pressed && { opacity: 0.6 }]}>
              <Ionicons name="add" size={22} color={theme.colors.accent} />
              <Text style={[typography.caption, { color: theme.colors.accent, fontWeight: '600' }]}>{t.editor.addPage}</Text>
            </Pressable>
          ) : null}
          renderItem={({ item: page, index }) => {
            const active = index === currentPage;
            return (
              <View key={page.id} style={styles.thumbItem}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.editor.goToPageA11y(index + 1)}
                  accessibilityHint={onDeletePage ? t.editor.pageThumbnailHint : undefined}
                  accessibilityActions={onDeletePage ? [{ name: 'delete', label: t.editor.deletePage }] : undefined}
                  onAccessibilityAction={event => {
                    if (event.nativeEvent.actionName === 'delete') onDeletePage?.(index);
                  }}
                  testID={`page-thumbnail-${index + 1}`}
                  onPress={() => jumpToPageNumber(index + 1)}
                  onLongPress={onDeletePage ? () => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    onDeletePage(index);
                  } : undefined}
                  delayLongPress={350}
                  style={({ pressed }) => [
                    styles.thumbButton,
                    pressed && { opacity: 0.72 },
                  ]}
                >
                  <View
                    style={[
                      styles.thumbnail,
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
                      backgroundType={backgroundType} pdfUri={pdfUri} style={styles.previewImage} />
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
                {/* A sibling, not a child: iOS hides an accessible button's children. */}
                {onDeletePage ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={t.editor.deletePage}
                    testID={`page-delete-${index + 1}`} hitSlop={8}
                    onPress={() => onDeletePage(index)}
                    style={({ pressed }) => [styles.deleteButton,
                      { backgroundColor: theme.colors.toolbarBackground }, pressed && { opacity: 0.6 }]}>
                    <Ionicons name="trash-outline" size={13} color={theme.colors.destructive} />
                  </Pressable>
                ) : null}
              </View>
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
  jumpRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  jumpInput: {
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    fontWeight: '600',
    height: 30,
    letterSpacing: 0,
    minWidth: 40,
    paddingHorizontal: spacing.xs,
    paddingVertical: 0,
    textAlign: 'center',
  },
  jumpTotal: {
    letterSpacing: 0,
    marginLeft: spacing.xs,
  },
  thumbList: {
    alignItems: 'center',
    paddingBottom: spacing.xl,
    paddingTop: spacing.md,
  },
  thumbItem: {
    alignSelf: 'center',
  },
  thumbButton: {
    alignItems: 'center',
  },
  thumbnail: {
    borderRadius: radius.sm,
    borderWidth: 1.5,
    height: THUMBNAIL_HEIGHT,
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
  deleteButton: {
    alignItems: 'center',
    borderRadius: radius.pill,
    bottom: spacing.xs,
    height: 22,
    justifyContent: 'center',
    left: spacing.xs,
    position: 'absolute',
    width: 22,
  },
  addPage: {
    alignItems: 'center',
    borderRadius: radius.sm,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    gap: 2,
    height: THUMBNAIL_HEIGHT * 0.6,
    justifyContent: 'center',
    marginTop: spacing.md,
    width: THUMBNAIL_WIDTH,
  },
  pageNumberPill: {
    borderRadius: radius.pill,
    overflow: 'hidden',
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
});
