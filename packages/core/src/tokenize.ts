import { DE_STOPWORDS, EN_STOPWORDS } from "./language";

/** Words and numbers; "3.14", "1,5" and "2019-05" style tokens stay whole. */
const TOKEN = /[\p{L}\p{N}]+(?:[.,:-][\p{N}]+)*/gu;

/** Suffixes stripped before matching, longest first. Shared by English and German. */
const SUFFIXES = [
  "ations",
  "ation",
  "ungen",
  "heiten",
  "keiten",
  "ings",
  "ing",
  "heit",
  "keit",
  "ung",
  "ies",
  "edly",
  "ed",
  "ern",
  "es",
  "en",
  "er",
  "ly",
  "e",
  "s",
  "n",
];

/** Lowercases, removes diacritics ("Müller" → "muller") and maps ß to ss. */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/ß/g, "ss").normalize("NFKD").replace(/\p{M}/gu, "");
}

/**
 * A deliberately simple suffix stripper. It isn't linguistically correct, but it is applied
 * the same way to claims and passages, which is all that matching needs.
 */
export function stem(token: string): string {
  if (token.length <= 4 || /\p{N}/u.test(token)) return token;
  for (const suffix of SUFFIXES) {
    if (token.endsWith(suffix) && token.length - suffix.length >= 3) {
      const base = token.slice(0, -suffix.length);
      return suffix === "ies" ? `${base}y` : base;
    }
  }
  return token;
}

/** Tokens for matching: normalised, stopwords removed, stemmed. Numbers are kept as written. */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const match of normalize(text).matchAll(TOKEN)) {
    const token = match[0];
    if (EN_STOPWORDS.has(token) || DE_STOPWORDS.has(token)) continue;
    tokens.push(stem(token));
  }
  return tokens;
}
