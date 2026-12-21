import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SearchHit } from '../../search/match';

export interface SearchHighlightsProps {
  hits: SearchHit[];
  current: number;
  pageHeight: number;
  /** Only hits on pages near this one are drawn. */
  visiblePage: number;
}

/** Pages either side of the visible page that also get highlights. */
const PAGE_WINDOW = 2;
/** Breathing room around a word box, in page points. */
const OUTSET = 2;

/**
 * Translucent marks over matched words, drawn in document coordinates inside
 * the zoomed content, so they stay on their words at any zoom and in both
 * page directions. Rendered through the canvas's persistent overlay, which
 * stays visible while annotations are hidden.
 */
export const SearchHighlights = memo(function SearchHighlights({ hits, current, pageHeight, visiblePage }: SearchHighlightsProps) {
  return (
    <>
      {hits.map((hit, hitIndex) => Math.abs(hit.pageIndex - visiblePage) > PAGE_WINDOW ? null : hit.boxes.map((box, boxIndex) => (
        <View
          // Hits are recomputed as a whole; position identifies a mark.
          key={`${hitIndex}:${boxIndex}`}
          testID={hitIndex === current ? 'search-highlight-current' : 'search-highlight'}
          pointerEvents="none"
          style={[
            styles.mark,
            hitIndex === current ? styles.current : styles.other,
            {
              left: box.x - OUTSET,
              top: hit.pageIndex * pageHeight + box.y - OUTSET,
              width: box.width + OUTSET * 2,
              height: box.height + OUTSET * 2,
            },
          ]}
        />
      )))}
    </>
  );
});

const styles = StyleSheet.create({
  mark: { position: 'absolute', borderRadius: 3 },
  // Yellow reads as a highlighter on white and dark paper alike.
  other: { backgroundColor: 'rgba(255, 204, 0, 0.30)' },
  current: { backgroundColor: 'rgba(255, 149, 0, 0.45)', borderColor: 'rgba(255, 149, 0, 0.9)', borderWidth: 1 },
});
