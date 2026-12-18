import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { Sheet } from '../ui/Sheet';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import type { FolderMetadata } from '../../types/note';
import { flattenFolderTree } from '../../services/folderTree';

const INDENT = 18;
const MAX_INDENT_DEPTH = 8;

export interface FolderPickerSheetProps {
  visible: boolean;
  /** Every live folder; shown as a tree. */
  folders: FolderMetadata[];
  currentFolderId: string | null;
  /** Folders that cannot be chosen (a moved folder and its descendants). */
  disabledIds?: ReadonlySet<string>;
  onPick: (folderId: string | null) => void;
  onClose: () => void;
}

export function FolderPickerSheet({
  visible,
  folders,
  currentFolderId,
  disabledIds,
  onPick,
  onClose,
}: FolderPickerSheetProps) {
  const theme = useTheme();
  const rows = React.useMemo(
    () => flattenFolderTree([...folders].sort((a, b) => a.name.localeCompare(b.name))),
    [folders],
  );
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text
        style={[
          typography.title,
          { color: theme.colors.text, marginBottom: spacing.md },
        ]}
      >
        {t.library.moveTitle}
      </Text>
      <ScrollView
        style={{ maxHeight: 380 }}
        contentContainerStyle={{ paddingBottom: spacing.sm }}
      >
        <Row
          testID="folder-picker-root"
          label={t.library.root}
          iconName="folder-open"
          active={currentFolderId === null}
          onPress={() => {
            onPick(null);
            onClose();
          }}
          theme={theme}
        />
        {rows.map(({ folder, depth }) => (
          <Row
            key={folder.id}
            testID={`folder-picker-${folder.name}`}
            label={folder.name}
            iconName="folder"
            depth={depth}
            disabled={disabledIds?.has(folder.id) ?? false}
            active={currentFolderId === folder.id}
            onPress={() => {
              onPick(folder.id);
              onClose();
            }}
            theme={theme}
          />
        ))}
      </ScrollView>
    </Sheet>
  );
}

function Row({
  testID,
  label,
  iconName,
  active,
  depth = 0,
  disabled = false,
  onPress,
  theme,
}: {
  testID: string;
  label: string;
  iconName: keyof typeof MaterialIcons.glyphMap;
  active: boolean;
  depth?: number;
  disabled?: boolean;
  onPress: () => void;
  theme: ReturnType<typeof useTheme>;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      style={({ pressed }) => [
        styles.row,
        {
          marginLeft: Math.min(depth, MAX_INDENT_DEPTH) * INDENT,
          opacity: disabled ? 0.4 : 1,
          backgroundColor: active
            ? theme.colors.accentMuted
            : pressed
              ? theme.colors.surfaceMuted
              : 'transparent',
        },
      ]}
    >
      <MaterialIcons
        name={iconName}
        size={22}
        color={active ? theme.colors.accent : theme.colors.textSecondary}
      />
      <Text
        style={[
          typography.body,
          {
            color: active ? theme.colors.accent : theme.colors.text,
            marginLeft: spacing.md,
            flex: 1,
          },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {active ? (
        <MaterialIcons name="check" size={20} color={theme.colors.accent} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderRadius: radius.md,
    marginBottom: spacing.xs,
  },
});
