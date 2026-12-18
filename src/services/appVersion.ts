import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** "1.3.9 (54)", the marketing version with this platform's build number. */
export function appVersionLabel(): string {
  const version = Constants.expoConfig?.version ?? 'unknown';
  const build = Platform.OS === 'ios'
    ? Constants.expoConfig?.ios?.buildNumber
    : Constants.expoConfig?.android?.versionCode?.toString();
  return build ? `${version} (${build})` : version;
}
