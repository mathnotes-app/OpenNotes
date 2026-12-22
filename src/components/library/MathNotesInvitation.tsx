import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MathNotesIcon } from './MathNotesIcon';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';

/**
 * An optional, local-only invitation. No note content or identifier leaves
 * OpenNotes. Eligibility lives in useLibraryPromo.
 */
export function MathNotesInvitation({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }) {
  const theme = useTheme();

  return (
    <View testID="mathnotes-card" style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.divider }]}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${t.mathNotes.title}. ${t.mathNotes.description} ${t.mathNotes.store}`}
        style={({ pressed }) => [styles.content, pressed && { opacity: 0.65 }]}
        onPress={onOpen}
      >
        <MathNotesIcon size={50} />
        <View style={styles.copy}>
          <Text style={[styles.title, { color: theme.colors.text }]}>{t.mathNotes.title}</Text>
          <Text style={[styles.description, { color: theme.colors.textSecondary }]}>{t.mathNotes.description}</Text>
          <Text style={[styles.store, { color: theme.isDark ? '#72B8FF' : '#005AB9' }]}>
            {t.mathNotes.store} <Ionicons name="open-outline" size={13} />
          </Text>
        </View>
      </Pressable>
      <Pressable testID="mathnotes-dismiss" accessibilityRole="button" accessibilityLabel={t.mathNotes.dismiss}
        onPress={onDismiss} style={styles.dismiss}>
        <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, marginHorizontal: 12, marginTop: 8, borderRadius: 12 },
  content: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingVertical: 9, paddingLeft: 12 },
  copy: { flex: 1 },
  title: { fontSize: 15, fontWeight: '600' },
  description: { fontSize: 13, marginTop: 2 },
  store: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  dismiss: { padding: 12, alignSelf: 'flex-start' },
});
