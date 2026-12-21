/**
 * Search text folding and tokenizing. Pure: loads under `node --test`.
 *
 * Folding makes matching ignore case, diacritics and compatibility forms
 * (full-width letters, ligatures): "Résumé", "RESUME" and "ｒｅｓｕｍｅ" all
 * fold to "resume". Tokens are runs of letters and digits; scripts written
 * without spaces (Han, kana, Thai, ...) yield one token per character so a
 * phrase in them matches as a character sequence.
 */

// Kana voicing marks change the letter (か/が), so they are kept.
const MARKS = /(?![\u3099\u309A])\p{M}/gu;
const MARK_CHAR = /\p{M}/u;
const WORD_CHAR = /[\p{L}\p{N}]/u;
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/** Letters NFKD does not decompose into a base letter plus marks. */
const LETTER_FOLDS: Record<string, string> = {
  'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ł': 'l', 'ı': 'i', 'ħ': 'h', 'ŧ': 't',
};
const LETTER_FOLD_PATTERN = new RegExp(`[${Object.keys(LETTER_FOLDS).join('')}]`, 'g');

export function foldText(text: string): string {
  return text.normalize('NFKD').replace(MARKS, '').toLowerCase()
    .replace(LETTER_FOLD_PATTERN, letter => LETTER_FOLDS[letter] ?? letter)
    .normalize('NFC');
}

export interface TextToken {
  /** Folded token text. */
  text: string;
  /** UTF-16 offsets of the token in the unfolded source. */
  start: number;
  end: number;
}

/**
 * Tokenizes the original text, folding each token separately so the offsets
 * still point into the text that was recognized or typed.
 */
export function tokenize(text: string): TextToken[] {
  const tokens: TextToken[] = [];
  let runStart = -1;
  const flush = (end: number) => {
    if (runStart < 0) return;
    const folded = foldText(text.slice(runStart, end));
    if (folded) tokens.push({ text: folded, start: runStart, end });
    runStart = -1;
  };
  let index = 0;
  for (const char of text) {
    const next = index + char.length;
    if (UNSPACED.test(char)) {
      flush(index);
      tokens.push({ text: foldText(char), start: index, end: next });
    } else if (WORD_CHAR.test(char) || (runStart >= 0 && MARK_CHAR.test(char))) {
      if (runStart < 0) runStart = index;
    } else {
      flush(index);
    }
    index = next;
  }
  flush(index);
  return tokens;
}

/** Folded query tokens; empty when the query has no letters or digits. */
export function queryTokens(query: string): string[] {
  return tokenize(query).map(token => token.text);
}

/** True when the text is written in a script that does not use spaces. */
export function isUnspaced(text: string): boolean {
  return UNSPACED.test(text);
}

/** Joins words with spaces, except between characters of unspaced scripts. */
export function joinWords(words: string[]): string {
  return words.reduce((text, word) => {
    if (!text) return word;
    const glue = isUnspaced(text[text.length - 1]) && isUnspaced(word[0]) ? '' : ' ';
    return text + glue + word;
  }, '');
}
