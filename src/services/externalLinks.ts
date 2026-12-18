import { Alert, Linking } from 'react-native';

export const OPEN_NOTES_LINKS = {
  community: 'https://discord.gg/HssszDWrnC',
  github: 'https://github.com/mathnotes-app/OpenNotes',
  mathNotes: 'https://apps.apple.com/app/id6751956086',
  playStore: 'https://play.google.com/store/apps/details?id=com.builderpro.opennotes',
  privacy: 'https://mathnotes-app.github.io/OpenNotes/privacy/',
  support: 'https://mathnotes-app.github.io/OpenNotes/support/',
  terms: 'https://mathnotes-app.github.io/OpenNotes/terms/',
} as const;

export async function openExternalLink(url: string, source: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch (error) {
    if (__DEV__) console.warn(`[${source}] open link failed`, error);
    Alert.alert('Could not open link', 'Please try again.');
    return false;
  }
}
