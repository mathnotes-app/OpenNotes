import { t } from '../i18n';
import type { BackgroundType } from '../types/note';
import type { PaperPreset } from './defaultPaper';

/** Spoken and settings name of a paper, e.g. "Lined, Narrow". */
export function paperName(type: BackgroundType, lineSpacing: PaperPreset): string {
  return type === 'lined' ? `${t.library.backgrounds.lined}, ${t.library.lineSpacing[lineSpacing]}` : t.library.backgrounds[type];
}
