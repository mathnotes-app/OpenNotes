import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { MathNotesIcon } from './MathNotesIcon';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { Sheet } from '../ui/Sheet';
import { OPEN_NOTES_LINKS, openExternalLink } from '../../services/externalLinks';
import { openGithubToStar } from '../../services/githubStarService';
import { t } from '../../i18n';
import { ICloudDriveSettings } from './ICloudDriveSettings';

interface OpenNotesSheetProps {
  visible: boolean;
  onClose: () => void;
  onJoinCommunity: () => void;
  onRate: () => void;
  onViewIntroduction: () => void;
  /** Hides the backup row entirely on unsupported platforms. */
  backupSupported: boolean;
  /** null while loading; the switch is hidden until known. */
  backupEnabled: boolean | null;
  backupSubtitle: string;
  onToggleBackup: (enabled: boolean) => void;
}

export function OpenNotesSheet({
  visible,
  onClose,
  onJoinCommunity,
  onRate,
  onViewIntroduction,
  backupSupported,
  backupEnabled,
  backupSubtitle,
  onToggleBackup,
}: OpenNotesSheetProps) {
  const theme = useTheme();

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView
        bounces={false}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text
          maxFontSizeMultiplier={2}
          style={[styles.title, { color: theme.colors.text }]}
        >
          {t.sheet.title}
        </Text>
        <Text
          maxFontSizeMultiplier={2}
          style={[styles.subtitle, { color: theme.colors.textSecondary }]}
        >
          {t.sheet.subtitle}
        </Text>

        <View
          style={[
            styles.actions,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.divider,
            },
          ]}
        >
          <SupportRow
            icon="people-outline"
            title={t.sheet.joinTitle}
            subtitle={t.sheet.joinSubtitle}
            onPress={onJoinCommunity}
          />
          <SupportRow
            icon="star-outline"
            title={t.sheet.rateTitle}
            subtitle={Platform.OS === 'android' ? t.sheet.rateSubtitlePlay : t.sheet.rateSubtitle}
            onPress={onRate}
          />
          <SupportRow
            icon="logo-github"
            title={t.sheet.githubTitle}
            subtitle={t.sheet.githubSubtitle}
            onPress={() => {
              // The permanent home of the star request: opening it answers the card too.
              void openGithubToStar('OpenNotesSheet');
            }}
          />
          {Platform.OS === 'ios' ? (
            <SupportRow
              icon={<MathNotesIcon size={38} />}
              title={t.mathNotes.title}
              subtitle={t.mathNotes.description}
              onPress={() => {
                void openExternalLink(OPEN_NOTES_LINKS.mathNotes, 'OpenNotesSheet');
              }}
            />
          ) : null}
          <SupportRow
            icon="book-outline"
            title={t.sheet.missionTitle}
            subtitle={t.sheet.missionSubtitle}
            onPress={onViewIntroduction}
            isLast
          />
        </View>

        {backupSupported ? (
          <View
            style={[
              styles.actions,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.divider,
              },
            ]}
          >
          <SupportRow
            icon="cloud-outline"
            title={t.backup.rowTitle}
            subtitle={backupSubtitle}
            isLast
            trailing={
              backupEnabled !== null ? (
                <Switch
                  accessibilityLabel={t.backup.rowTitle}
                  value={backupEnabled}
                  onValueChange={onToggleBackup}
                />
              ) : null
            }
          />
          <ICloudDriveSettings visible={visible} />
          </View>
        ) : null}

        <View style={styles.utilityLinks}>
          <UtilityLink
            label={t.sheet.privacy}
            onPress={() => {
              void openExternalLink(OPEN_NOTES_LINKS.privacy, 'OpenNotesSheet');
            }}
          />
          <UtilityLink
            label={t.sheet.terms}
            onPress={() => {
              void openExternalLink(OPEN_NOTES_LINKS.terms, 'OpenNotesSheet');
            }}
          />
          <UtilityLink
            label={t.sheet.support}
            onPress={() => {
              void openExternalLink(OPEN_NOTES_LINKS.support, 'OpenNotesSheet');
            }}
          />
        </View>
      </ScrollView>
    </Sheet>
  );
}

function SupportRow({
  icon,
  title,
  subtitle,
  onPress,
  isLast = false,
  trailing,
}: {
  icon: keyof typeof Ionicons.glyphMap | React.ReactElement;
  title: string;
  subtitle: string;
  onPress?: () => void;
  isLast?: boolean;
  /** Right-side accessory; defaults to a chevron for pressable rows. */
  trailing?: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        !isLast && {
          borderBottomColor: theme.colors.divider,
          borderBottomWidth: StyleSheet.hairlineWidth,
        },
        pressed && onPress && { backgroundColor: theme.colors.surfaceMuted },
      ]}
    >
      {typeof icon === 'string' ? (
        <View style={[styles.rowIcon, { backgroundColor: theme.colors.accent }]}>
          <Ionicons name={icon} color="#FFFFFF" size={18} />
        </View>
      ) : icon}
      <View style={styles.rowCopy}>
        <Text
          maxFontSizeMultiplier={1.8}
          style={[styles.rowTitle, { color: theme.colors.text }]}
        >
          {title}
        </Text>
        <Text
          maxFontSizeMultiplier={1.8}
          style={[styles.rowSubtitle, { color: theme.colors.textSecondary }]}
        >
          {subtitle}
        </Text>
      </View>
      {trailing !== undefined ? (
        trailing
      ) : (
        <Ionicons name="chevron-forward" size={18} color={theme.colors.textTertiary} />
      )}
    </Pressable>
  );
}

function UtilityLink({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={({ pressed }) => [styles.utilityLink, pressed && { opacity: 0.62 }]}
    >
      <Text
        maxFontSizeMultiplier={1.5}
        numberOfLines={1}
        style={[typography.footnote, { color: theme.colors.textSecondary }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xs },
  title: {
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: -1,
  },
  subtitle: {
    fontSize: 15,
    marginTop: spacing.sm,
  },
  actions: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: spacing.xl,
    overflow: 'hidden',
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    minHeight: 68,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowIcon: {
    alignItems: 'center',
    borderRadius: radius.md,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  rowCopy: { flex: 1 },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  utilityLinks: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing.lg,
  },
  utilityLink: {
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: spacing.md,
  },
});
