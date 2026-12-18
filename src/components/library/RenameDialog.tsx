import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export interface RenameDialogProps {
  visible: boolean;
  title: string;
  initialValue: string;
  placeholder?: string;
  confirmLabel?: string;
  validate?: (value: string) => boolean;
  hint?: string;
  onDismiss?: () => void;
  onCancel: () => void;
  onConfirm: (value: string) => void;
}

export function RenameDialog({
  visible,
  title,
  initialValue,
  placeholder,
  validate,
  hint,
  onDismiss,
  confirmLabel = t.common.save,
  onCancel,
  onConfirm,
}: RenameDialogProps) {
  const theme = useTheme();
  const [value, setValue] = useState(initialValue);
  const valid = !validate || validate(value);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (visible) {
      setValue(initialValue);
      const t = setTimeout(() => inputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [initialValue, visible]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
      onDismiss={onDismiss}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={[styles.scrim, { backgroundColor: theme.colors.overlayScrim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.colors.surfaceElevated,
                shadowColor: theme.colors.cardShadow,
              },
            ]}
          >
            <Text style={[typography.headline, { color: theme.colors.text }]}>{title}</Text>
            {hint && <Text style={[typography.caption, { color: valid ? theme.colors.textSecondary : theme.colors.destructive }]}>{hint}</Text>}
            {/* Uncontrolled: a controlled `value` lets a busy JS thread echo a
                stale string back to the native field and erase keystrokes
                typed in between (fast or hardware-keyboard typing). The Modal
                unmounts its content while hidden, so each opening starts from
                `initialValue`; the key also resets it if that changes while open. */}
            <TextInput
              key={initialValue}
              selectTextOnFocus={!!validate}
              ref={inputRef}
              defaultValue={initialValue}
              onChangeText={setValue}
              placeholder={placeholder}
              placeholderTextColor={theme.colors.textTertiary}
              style={[
                styles.input,
                {
                  color: theme.colors.text,
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.divider,
                },
                typography.body,
              ]}
              autoCapitalize="sentences"
              returnKeyType="done"
              onSubmitEditing={() => valid && onConfirm(value)}
            />
            <View style={styles.row}>
              <Pressable
                style={[styles.button, { backgroundColor: theme.colors.surfaceMuted }]}
                onPress={onCancel}
              >
                <Text style={[typography.headline, { color: theme.colors.text }]}>{t.common.cancel}</Text>
              </Pressable>
              <Pressable
                disabled={!valid}
                style={[styles.button, { backgroundColor: theme.colors.accent, opacity: valid ? 1 : 0.4 }]}
                onPress={() => onConfirm(value)}
              >
                <Text style={[typography.headline, { color: '#FFFFFF' }]}>{confirmLabel}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: radius.lg,
    padding: spacing.lg,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 1,
    shadowRadius: 24,
    elevation: 24,
  },
  input: {
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.md,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  button: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
