import { StyleSheet } from 'react-native';
import { radius } from '../../theme/spacing';
import { BUTTON_MARGIN, BUTTON_MARGIN_COMPACT, BUTTON_SIZE, BUTTON_SIZE_COMPACT, DIVIDER_MARGIN } from './toolbarDocking';

/** Shared geometry for every floating-toolbar button, derived from the docking metrics. */
export const toolbarButtonStyles = StyleSheet.create({
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    margin: BUTTON_MARGIN,
  },
  compact: {
    width: BUTTON_SIZE_COMPACT,
    height: BUTTON_SIZE_COMPACT,
    margin: BUTTON_MARGIN_COMPACT,
  },
  verticalLineDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
    marginHorizontal: DIVIDER_MARGIN,
  },
  horizontalLineDivider: {
    height: StyleSheet.hairlineWidth,
    width: 24,
    marginVertical: DIVIDER_MARGIN,
  },
});

export function toolbarIconSize(compact: boolean): number {
  return compact ? 18 : 20;
}
