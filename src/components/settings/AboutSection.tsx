import React from 'react';
import { OPEN_NOTES_LINKS, openExternalLink } from '../../services/externalLinks';
import { t } from '../../i18n';
import { appVersionLabel } from '../../services/appVersion';
import { openGithubToStar } from '../../services/githubStarService';
import { InfoRow, LinkRow, SettingsSection } from './SettingsRows';

export function AboutSection() {
  const open = (url: string) => { void openExternalLink(url, 'SettingsAbout'); };
  return <SettingsSection title={t.settings.sections.about} testID="settings-section-about">
    <InfoRow label={t.settings.version} value={appVersionLabel()} testID="settings-app-version" />
    <LinkRow testID="settings-support" label={t.sheet.support} onPress={() => open(OPEN_NOTES_LINKS.support)} />
    <LinkRow testID="settings-privacy" label={t.sheet.privacy} onPress={() => open(OPEN_NOTES_LINKS.privacy)} />
    <LinkRow testID="settings-terms" label={t.sheet.terms} onPress={() => open(OPEN_NOTES_LINKS.terms)} />
    <LinkRow testID="settings-source" label={t.settings.sourceCode} onPress={() => open(OPEN_NOTES_LINKS.github)} icon="logo-github" />
    <LinkRow testID="settings-github-star" label={t.githubStar.settingsRow} onPress={() => void openGithubToStar('SettingsAbout')} icon="star-outline" />
  </SettingsSection>;
}
