import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { CoverPreset } from '../../utils/coverPresets';

/** Draws a built-in cover with plain views, so it is crisp at any size. Fills its parent. */
export function PresetCover({ preset }: { preset: CoverPreset }) {
  const { base, spine, accent, pattern } = preset;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: base, overflow: 'hidden' }]}>
      {pattern === 'band' ? <View style={[styles.band, { backgroundColor: accent }]} /> : null}
      {pattern === 'label' ? <View style={[styles.label, { backgroundColor: accent }]} /> : null}
      {pattern === 'circle' ? <View style={[styles.circle, { backgroundColor: accent }]} /> : null}
      {pattern === 'stripes' ? (
        <View style={styles.stripes}>
          {STRIPES.map(i => <View key={i} style={[styles.stripe, { backgroundColor: accent }]} />)}
        </View>
      ) : null}
      {pattern === 'dots' ? (
        <View style={styles.dots}>
          {DOT_ROWS.map(row => (
            <View key={row} style={styles.dotRow}>
              {DOT_COLUMNS.map(col => <View key={col} style={[styles.dot, { backgroundColor: accent }]} />)}
            </View>
          ))}
        </View>
      ) : null}
      {pattern === 'grid' ? (
        <>
          {GRID.map(i => (
            <View key={`h${i}`} style={[styles.gridH, { top: `${(i + 1) * 12.5}%`, backgroundColor: accent }]} />
          ))}
          {GRID.slice(0, 5).map(i => (
            <View key={`v${i}`} style={[styles.gridV, { left: `${(i + 1) * 16.6}%`, backgroundColor: accent }]} />
          ))}
        </>
      ) : null}
      <View style={[styles.spine, { backgroundColor: spine }]} />
      <View style={styles.spineEdge} />
    </View>
  );
}

const STRIPES = [0, 1, 2, 3, 4, 5];
const DOT_ROWS = [0, 1, 2, 3, 4, 5, 6];
const DOT_COLUMNS = [0, 1, 2, 3, 4];
const GRID = [0, 1, 2, 3, 4, 5, 6];

const styles = StyleSheet.create({
  spine: { bottom: 0, left: 0, position: 'absolute', top: 0, width: '9%' },
  spineEdge: { backgroundColor: 'rgba(255,255,255,0.18)', bottom: 0, left: '9%', position: 'absolute', top: 0, width: 1 },
  band: { height: '9%', left: 0, opacity: 0.9, position: 'absolute', right: 0, top: '64%' },
  label: { borderRadius: 4, height: '15%', left: '24%', opacity: 0.92, position: 'absolute', right: '12%', top: '22%' },
  circle: { aspectRatio: 1, borderRadius: 1000, bottom: '-22%', opacity: 0.85, position: 'absolute', right: '-26%', width: '82%' },
  stripes: { bottom: 0, flexDirection: 'row', justifyContent: 'space-evenly', left: '9%', position: 'absolute', right: 0, top: 0 },
  stripe: { opacity: 0.42, width: '6%' },
  dots: { bottom: '8%', justifyContent: 'space-between', left: '18%', position: 'absolute', right: '8%', top: '8%' },
  dotRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dot: { aspectRatio: 1, borderRadius: 100, opacity: 0.7, width: '7%' },
  gridH: { height: StyleSheet.hairlineWidth * 2, left: 0, opacity: 0.8, position: 'absolute', right: 0 },
  gridV: { bottom: 0, opacity: 0.8, position: 'absolute', top: 0, width: StyleSheet.hairlineWidth * 2 },
});
