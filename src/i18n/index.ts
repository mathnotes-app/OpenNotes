import { en, type Strings } from './locales/en';
import { de } from './locales/de';
import { fr } from './locales/fr';
import { es } from './locales/es';
import { it } from './locales/it';
import { pt } from './locales/pt';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { nl } from './locales/nl';
import { ru } from './locales/ru';
import { zhHans } from './locales/zhHans';
import { zhHant } from './locales/zhHant';

import { portable as portableEn, type PortableStrings } from './portable/en';
import { portable as portableDe } from './portable/de';
import { portable as portableFr } from './portable/fr';
import { portable as portableEs } from './portable/es';
import { portable as portableIt } from './portable/it';
import { portable as portablePt } from './portable/pt';
import { portable as portableJa } from './portable/ja';
import { portable as portableKo } from './portable/ko';
import { portable as portableNl } from './portable/nl';
import { portable as portableRu } from './portable/ru';
import { portable as portableZhHans } from './portable/zhHans';
import { portable as portableZhHant } from './portable/zhHant';

type Language = 'en' | 'de' | 'fr' | 'es' | 'it' | 'pt' | 'ja' | 'ko' | 'nl' | 'ru' | 'zhHans' | 'zhHant';

/** Each language's catalogs. File export and import strings live in ./portable. */
const CATALOGS: Record<Language, { strings: Strings; portable: PortableStrings }> = {
  en: { strings: en, portable: portableEn },
  de: { strings: de, portable: portableDe },
  fr: { strings: fr, portable: portableFr },
  es: { strings: es, portable: portableEs },
  it: { strings: it, portable: portableIt },
  pt: { strings: pt, portable: portablePt },
  ja: { strings: ja, portable: portableJa },
  ko: { strings: ko, portable: portableKo },
  nl: { strings: nl, portable: portableNl },
  ru: { strings: ru, portable: portableRu },
  zhHans: { strings: zhHans, portable: portableZhHans },
  zhHant: { strings: zhHant, portable: portableZhHant },
};

const BY_LANGUAGE: Record<string, Language> = {
  en: 'en', de: 'de', fr: 'fr', es: 'es', it: 'it', pt: 'pt', ja: 'ja', ko: 'ko', nl: 'nl', ru: 'ru',
};

const TRADITIONAL_REGIONS = new Set(['TW', 'HK', 'MO']);

/**
 * Resolves the string catalog once at startup from the device's preferred
 * languages (a locale change on iOS restarts the app, so static resolution
 * is safe). Falls back to English for unsupported languages or if the
 * localization module is unavailable.
 */
interface DeviceLocale {
  languageCode: string | null;
  languageScriptCode?: string | null;
  languageRegionCode?: string | null;
  regionCode: string | null;
}

function resolveLanguage(): Language {
  let locales: DeviceLocale[];
  try {
    // Required lazily inside try: importing expo-localization throws at load
    // time when the native module is absent (older binary, unit tests), and
    // the app must fall back to English rather than crash.
    const { getLocales } = require('expo-localization') as {
      getLocales: () => DeviceLocale[];
    };
    locales = getLocales();
  } catch {
    return 'en';
  }
  for (const locale of locales) {
    const lang = locale.languageCode;
    if (!lang) continue;
    if (lang === 'zh') {
      // The script code is authoritative when present (iOS always sets it
      // for Chinese); the region is only a fallback, and the LANGUAGE's
      // region at that - regionCode is the device Region setting, which must
      // not override an explicit Hans/Hant choice.
      const traditional = locale.languageScriptCode
        ? locale.languageScriptCode === 'Hant'
        : TRADITIONAL_REGIONS.has(locale.languageRegionCode ?? locale.regionCode ?? '');
      return traditional ? 'zhHant' : 'zhHans';
    }
    const match = BY_LANGUAGE[lang];
    if (match) return match;
  }
  return 'en';
}

/**
 * The device's region (for example "US" or "DE") from its first preferred
 * locale, or null when it is unknown or the localization module is missing.
 * The region, not the language, decides conventions such as paper size.
 */
function resolveRegionCode(): string | null {
  try {
    const { getLocales } = require('expo-localization') as {
      getLocales: () => DeviceLocale[];
    };
    for (const locale of getLocales()) {
      if (locale.regionCode) return locale.regionCode;
    }
    return null;
  } catch {
    return null;
  }
}

export const regionCode = resolveRegionCode();

const catalog = CATALOGS[resolveLanguage()];

/** The active string catalog. Import `t` and read `t.section.key`. */
export const t = { ...catalog.strings, portable: catalog.portable, drive: {
  title: 'iCloud Drive',
  details: 'To create the OpenNotes folder in Files, open a notebook’s ••• menu and choose Add to iCloud Drive.',
  enabled: 'Use ••• → Add to iCloud Drive on each notebook. Changes sync when you return to the library.',
  pending: 'Sync pending. Check your connection and available iCloud storage.',
  unavailable: 'iCloud Drive is unavailable. Check your Apple Account and iCloud Drive settings.',
  add: 'Add to iCloud Drive',
  addTitle: 'Add this notebook to iCloud Drive?',
  addDetails: 'Your notebook and its attachments will appear in the OpenNotes folder in Files and sync through your Apple Account.',
  added: 'Notebook added for syncing',
  savedDetails: 'Once synced, find it in Files → iCloud Drive → OpenNotes. If it’s missing, check your available iCloud storage.',
  failed: 'Could not open or sync this notebook. Your local notes are still on this device.',
  conflictCopy: (title: string) => `${title} (Conflict copy)`,
} };
