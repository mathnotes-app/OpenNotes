import { useColorScheme } from 'react-native';
import { useMemo } from 'react';
import { darkColors, lightColors } from '../theme/colors';
import type { ColorPalette } from '../theme/colors';
import { resolveInkDisplayAppearance, type InkDisplayAppearance } from '@mathnotes/mobile-ink';
import { usePreferences } from './Preferences';

export interface Theme {
  colors: ColorPalette;
  isDark: boolean;
}

export function useTheme(): Theme {
  const scheme = useColorScheme();
  const { appearance } = usePreferences();
  return useMemo<Theme>(() => {
    const isDark = appearance === 'system' ? scheme === 'dark' : appearance === 'dark';
    return { colors: isDark ? darkColors : lightColors, isDark };
  }, [scheme, appearance]);
}

/**
 * Appearance of the paper and the ink drawn on it. Independent of the app
 * chrome so a dark app can still write on white paper.
 */
export function usePaperAppearance(): InkDisplayAppearance {
  const { isDark } = useTheme();
  const { paperAppearance } = usePreferences();
  const dark = paperAppearance === 'match' ? isDark : paperAppearance === 'dark';
  return resolveInkDisplayAppearance(dark ? 'dark' : 'light');
}
