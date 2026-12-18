import type { BackgroundType, LineSpacing } from '../types/note';

export type PaperPreset = Exclude<LineSpacing, `custom-${number}`>;
/**
 * Every blank paper, in picker order. The new-note picker renders this list
 * (plus PDF import), so the default-paper setting always matches a picker cell.
 */
export const PAPER_CHOICES = [
  'plain-standard', 'lined-standard', 'lined-narrow', 'lined-compact', 'grid-standard', 'dotted-standard', 'graph-standard',
] as const satisfies ReadonlyArray<`${Exclude<BackgroundType, 'pdf'>}-${PaperPreset}`>;

export type PaperChoice = (typeof PAPER_CHOICES)[number];

/** 'ask' keeps the paper picker; any other value is used when Return is pressed in it. */
export type DefaultPaper = 'ask' | PaperChoice;

export function isDefaultPaper(value: unknown): value is DefaultPaper {
  return value === 'ask' || (PAPER_CHOICES as readonly unknown[]).includes(value);
}

export function paperChoiceKey(type: BackgroundType, lineSpacing: PaperPreset): string {
  return `${type}-${lineSpacing}`;
}

export function parsePaperChoice(choice: PaperChoice): { type: Exclude<BackgroundType, 'pdf'>; lineSpacing: PaperPreset } {
  const [type, lineSpacing] = choice.split('-') as [Exclude<BackgroundType, 'pdf'>, PaperPreset];
  return { type, lineSpacing };
}
