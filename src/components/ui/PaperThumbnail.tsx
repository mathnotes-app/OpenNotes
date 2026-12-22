import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BackgroundType, LineSpacing } from '../../types/note';
import { hasGridSpacing, lineCount } from '../../utils/paperSpacing';

const WIDTH = 66;
const HEIGHT = 86;
/** Squares across the preview; the preview is a sketch of the paper, not a scale drawing. */
const SQUARES = 9;
const SQUARE = WIDTH / SQUARES;
const ROWS = Math.floor(HEIGHT / SQUARE);

const steps = (count: number) => Array.from({ length: count }, (_, index) => index);

/** A small picture of one paper, always light like the paper itself. */
export function PaperThumbnail({ type, lineSpacing = 'standard' }: { type: BackgroundType; lineSpacing?: LineSpacing }) {
  if (type === 'pdf') {
    return (
      <View style={styles.pdfLogo}>
        <View style={styles.pdfFold} />
        <View style={styles.pdfBand}>
          <Text style={styles.pdfText}>PDF</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.paper, type === 'lined' && [styles.ruled, linePreview(lineSpacing).style]]}>
      {type === 'lined' ? steps(linePreview(lineSpacing).count).map(index => <View key={index} style={styles.line} />) : null}
      {hasGridSpacing(type) ? <Squares type={type} /> : null}
    </View>
  );
}

function linePreview(spacing: LineSpacing): { count: number; style: { gap: number; paddingTop?: number } } {
  if (spacing.startsWith('custom-')) {
    const count = Math.max(5, Math.round(lineCount(spacing) * 0.42));
    return { count, style: { gap: 74 / count - 0.5, paddingTop: 5 } };
  }
  if (spacing === 'compact') return { count: 15, style: { gap: 2.5 } };
  if (spacing === 'narrow') return { count: 11, style: { gap: 4.5 } };
  return { count: 7, style: { gap: 7 } };
}

function Squares({ type }: { type: BackgroundType }) {
  if (type === 'dotted') {
    return <>{steps(ROWS).flatMap(row => steps(SQUARES).map(column => (
      <View key={`${row}-${column}`} style={[styles.dot, { left: (column + 0.5) * SQUARE - 0.75, top: (row + 0.5) * SQUARE - 0.75 }]} />
    )))}</>;
  }
  // Graph paper has a stronger line every few squares.
  const strong = (index: number) => type === 'graph' && index % 3 === 0 && styles.strong;
  return <>
    {steps(SQUARES - 1).map(index => (
      <View key={`v${index}`} style={[styles.vertical, { left: (index + 1) * SQUARE }, strong(index + 1)]} />
    ))}
    {steps(ROWS).map(index => (
      <View key={`h${index}`} style={[styles.horizontal, { top: (index + 1) * SQUARE }, strong(index + 1)]} />
    ))}
  </>;
}

const styles = StyleSheet.create({
  paper: {
    width: WIDTH,
    height: HEIGHT,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(60, 60, 67, 0.16)',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  ruled: { paddingHorizontal: 9, paddingTop: 14 },
  line: { height: StyleSheet.hairlineWidth, width: '100%', backgroundColor: 'rgba(10, 132, 255, 0.42)' },
  vertical: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: 'rgba(10, 132, 255, 0.36)' },
  horizontal: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(10, 132, 255, 0.36)' },
  strong: { backgroundColor: 'rgba(10, 132, 255, 0.85)' },
  dot: { position: 'absolute', width: 1.5, height: 1.5, borderRadius: 0.75, backgroundColor: 'rgba(10, 132, 255, 0.6)' },
  pdfLogo: {
    width: WIDTH,
    height: HEIGHT,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 59, 48, 0.28)',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  pdfFold: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 15,
    height: 15,
    borderLeftWidth: 15,
    borderBottomWidth: 15,
    borderLeftColor: 'rgba(255, 59, 48, 0.14)',
    borderBottomColor: 'transparent',
  },
  pdfBand: { backgroundColor: '#FF3B30', paddingVertical: 4, alignItems: 'center' },
  pdfText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0 },
});
