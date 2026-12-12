import React, { useRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export interface MenuAction {
  key: string;
  label: string;
  destructive?: boolean;
  afterDismiss?: boolean;
  onPress: () => void;
}

export interface ItemActionsMenuProps {
  visible: boolean;
  title?: string;
  actions: MenuAction[];
  onClose: () => void;
  onDismiss?: () => void;
}

export function ItemActionsMenu({ visible, title, actions, onClose, onDismiss }: ItemActionsMenuProps) {
  const theme = useTheme();
  const pending = useRef<(() => void) | null>(null);
  const handleDismiss = () => {
    const action = pending.current;
    pending.current = null;
    onDismiss?.();
    action?.();
  };
  return (
    <Sheet visible={visible} onClose={onClose} onDismiss={handleDismiss}>
      {title ? (
        <Text
          style={[
            typography.footnote,
            { color: theme.colors.textSecondary, marginBottom: spacing.sm },
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
      ) : null}
      <View style={styles.list}>
        {actions.map((action, idx) => (
          <Pressable
            key={action.key}
            onPress={() => {
              const defer = Platform.OS === 'ios' && action.afterDismiss;
              if (defer) pending.current = action.onPress;
              onClose();
              if (!defer) action.onPress();
            }}
            style={({ pressed }) => [
              styles.row,
              {
                backgroundColor: pressed
                  ? theme.colors.surfaceMuted
                  : theme.colors.surface,
                borderBottomWidth:
                  idx === actions.length - 1 ? 0 : StyleSheet.hairlineWidth,
                borderBottomColor: theme.colors.divider,
              },
            ]}
          >
            <Text
              style={[
                typography.body,
                {
                  color: action.destructive
                    ? theme.colors.destructive
                    : theme.colors.text,
                  fontWeight: '500',
                },
              ]}
            >
              {action.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: {
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  row: {
    paddingVertical: spacing.md + 2,
    paddingHorizontal: spacing.lg,
  },
});
