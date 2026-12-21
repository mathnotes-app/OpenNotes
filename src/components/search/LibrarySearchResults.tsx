import React, { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import type { NoteResult, PageResult } from '../../search/librarySearch';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export interface LibrarySearchResultsProps {
  results: NoteResult[];
  searching: boolean;
  indexing: boolean;
  /** Folder names by note, so notes with the same title can be told apart. */
  folderLabel: (noteId: string) => string | null;
  onOpen: (noteId: string, pageIndex: number | null) => void;
}

type Row =
  | { kind: 'note'; key: string; result: NoteResult }
  | { kind: 'page'; key: string; result: NoteResult; page: PageResult };

/** The most hit pages shown per note; the rest open from the note's find bar. */
const PAGES_PER_NOTE = 5;

function rowsFor(results: NoteResult[]): Row[] {
  return results.flatMap(result => [
    { kind: 'note' as const, key: `note:${result.noteId}`, result },
    ...result.pages.slice(0, PAGES_PER_NOTE).map(page => ({
      kind: 'page' as const, key: `page:${result.noteId}:${page.pageId}`, result, page,
    })),
  ]);
}

export function LibrarySearchResults({ results, searching, indexing, folderLabel, onOpen }: LibrarySearchResultsProps) {
  const theme = useTheme();
  const rows = useMemo(() => rowsFor(results), [results]);
  const footer = searching || indexing ? (
    <View style={styles.footer}>
      {searching ? <ActivityIndicator color={theme.colors.accent} accessibilityLabel={t.search.searching} /> : null}
      {indexing ? <Text style={[typography.footnote, styles.centered, { color: theme.colors.textSecondary }]}>
        {t.search.indexingNotice}</Text> : null}
    </View>
  ) : null;

  if (!rows.length && !searching) {
    return (
      <View style={styles.empty}>
        <Text testID="library-search-empty" style={[typography.callout, { color: theme.colors.textSecondary }]}>
          {t.search.noResults}</Text>
        {footer}
      </View>
    );
  }

  return (
    <FlatList
      testID="library-search-results"
      data={rows}
      keyExtractor={row => row.key}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.list}
      ListFooterComponent={footer}
      renderItem={({ item }) => item.kind === 'note'
        ? <NoteRow result={item.result} folder={folderLabel(item.result.noteId)} onOpen={onOpen} />
        : <PageRow result={item.result} page={item.page} onOpen={onOpen} />}
    />
  );
}

function NoteRow({ result, folder, onOpen }: {
  result: NoteResult; folder: string | null; onOpen: LibrarySearchResultsProps['onOpen'];
}) {
  const theme = useTheme();
  const title = result.title || t.common.untitled;
  const detail = [folder, result.titleMatches ? t.search.titleMatch : null].filter(Boolean).join(' · ');
  return (
    <Pressable testID={`search-result-note-${result.noteId}`} accessibilityRole="button"
      accessibilityLabel={result.titleMatches ? t.search.titleResultA11y(title) : title}
      onPress={() => onOpen(result.noteId, null)}
      style={({ pressed }) => [styles.noteRow, pressed && styles.pressed]}>
      <Ionicons name="document-text-outline" size={18} color={theme.colors.accent} />
      <View style={styles.flex}>
        <Text style={[typography.headline, { color: theme.colors.text }]} numberOfLines={1}>{title}</Text>
        {detail ? (
          <Text style={[typography.footnote, { color: theme.colors.textSecondary }]} numberOfLines={1}>{detail}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function PageRow({ result, page, onOpen }: {
  result: NoteResult; page: PageResult; onOpen: LibrarySearchResultsProps['onOpen'];
}) {
  const theme = useTheme();
  const { before, match, after } = page.snippet;
  const pageNumber = page.pageIndex + 1;
  return (
    <Pressable testID={`search-result-${result.noteId}-page-${pageNumber}`} accessibilityRole="button"
      accessibilityLabel={t.search.resultA11y(result.title || t.common.untitled, pageNumber,
        [before, match, after].filter(Boolean).join(' '))}
      onPress={() => onOpen(result.noteId, page.pageIndex)}
      style={({ pressed }) => [styles.pageRow, { backgroundColor: theme.colors.surface }, pressed && styles.pressed]}>
      <Text style={[typography.footnote, styles.pageLabel, { color: theme.colors.accent }]}>
        {t.search.pageResult(pageNumber)}</Text>
      <Text style={[typography.subhead, { color: theme.colors.textSecondary }]} numberOfLines={2}>
        {before ? `${before} ` : ''}
        <Text style={[styles.match, { color: theme.colors.text, backgroundColor: theme.colors.accentMuted }]}>{match}</Text>
        {after ? ` ${after}` : ''}
      </Text>
      {page.hitCount > 1 ? (
        <Text style={[typography.caption, { color: theme.colors.textTertiary }]}>
          {t.search.moreOnPage(page.hitCount - 1)}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 2 },
  noteRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  pageRow: { borderRadius: radius.md, gap: 2, marginBottom: spacing.xs, padding: spacing.md },
  pageLabel: { fontWeight: '600' },
  match: { fontWeight: '700' },
  empty: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xxxl, paddingHorizontal: spacing.lg },
  footer: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  centered: { textAlign: 'center' },
  pressed: { opacity: 0.6 },
});
