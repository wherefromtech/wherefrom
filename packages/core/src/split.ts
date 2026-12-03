import { resolveLanguage } from "./language";
import type { ClaimCandidate, Language, Segment } from "./types";

export type SplitOptions = {
  /** Language rules to apply. `auto` (the default) detects it from the text. */
  language?: Language | "auto";
};

/** Abbreviations that never end a sentence, lowercased and without the final dot. */
const ABBREVIATIONS: ReadonlySet<string> = new Set([
  // English
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "sr",
  "jr",
  "st",
  "vs",
  "inc",
  "ltd",
  "co",
  "corp",
  "dept",
  "approx",
  "est",
  "mt",
  "jan",
  "feb",
  "mar",
  "apr",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
  "cf",
  "al",
  // German
  "bzw",
  "ca",
  "vgl",
  "ggf",
  "evtl",
  "inkl",
  "exkl",
  "sog",
  "bspw",
  "zzgl",
  "hr",
  "fr",
  "jh",
  "mio",
  "mrd",
  "tsd",
  "gem",
  "lt",
  "ehem",
  "geb",
  "verh",
  "abt",
  "allg",
  "insb",
  "max",
  "min",
]);

/** Abbreviations that may end a sentence: they end one when an uppercase word follows. */
const FINAL_ABBREVIATIONS: ReadonlySet<string> = new Set(["etc", "usw", "u.ä", "o.ä"]);

/** Abbreviations that only stay inside a sentence when a number follows ("No. 5", "Nr. 3"). */
const NUMBER_ABBREVIATIONS: ReadonlySet<string> = new Set([
  "no",
  "nr",
  "art",
  "abs",
  "p",
  "pp",
  "vol",
  "fig",
  "sec",
  "ch",
  "s",
  "bd",
  "aufl",
]);

const TERMINATORS = new Set([".", "!", "?", "…"]);
const CLOSERS = new Set(['"', "'", ")", "]", "}", "”", "’", "»", "«", "“"]);
const DOTTED_INITIALS = /^\p{L}(\.\p{L})+$/u;
const LOWERCASE = /\p{Ll}/u;
const DIGIT = /\p{Nd}/u;

/** List markers, headings and quote markers at the start of a line. */
const LINE_MARKER = /^[ \t]*(?:[-*+•–]|\d{1,3}[.)]|[a-z]\)|#{1,6}|>)[ \t]+/;

type Block = { start: number; end: number };

/**
 * Splits text into sentences and list items, with character offsets into the original text.
 * `text.slice(segment.start, segment.end) === segment.text` holds for every segment.
 */
export function splitSentences(text: string, options: SplitOptions = {}): Segment[] {
  const language = resolveLanguage(options.language, text);
  const segments: Segment[] = [];
  for (const block of splitBlocks(text)) {
    for (const segment of splitBlock(text, block, language)) {
      segments.push(segment);
    }
  }
  return segments;
}

/**
 * Splits an AI answer into claim candidates. Sentences with nothing to check
 * (questions, greetings, lead-ins such as "Here is what I found:") are marked
 * `checkable: false` and later labelled `none` without a model call.
 */
export function splitAnswer(answer: string, options: SplitOptions = {}): ClaimCandidate[] {
  return splitSentences(answer, options).map((segment, index) => ({
    ...segment,
    id: `c${index}`,
    checkable: isCheckable(segment.text),
  }));
}

/** Breaks text into paragraphs, list items and headings. Wrapped lines stay in their block. */
function splitBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  let lineStart = 0;

  while (lineStart <= text.length) {
    const newline = text.indexOf("\n", lineStart);
    const lineEnd = newline === -1 ? text.length : newline;
    const line = text.slice(lineStart, lineEnd);

    if (line.trim() === "") {
      if (current) blocks.push(current);
      current = null;
    } else {
      const marker = LINE_MARKER.exec(line);
      if (marker) {
        if (current) blocks.push(current);
        current = { start: lineStart + marker[0].length, end: lineEnd };
        // A heading is always exactly one line.
        if (marker[0].trimStart().startsWith("#")) {
          blocks.push(current);
          current = null;
        }
      } else if (current) {
        current.end = lineEnd;
      } else {
        current = { start: lineStart, end: lineEnd };
      }
    }

    if (newline === -1) break;
    lineStart = newline + 1;
  }
  if (current) blocks.push(current);
  return blocks;
}

function splitBlock(text: string, block: Block, language: Language): Segment[] {
  const segments: Segment[] = [];
  let sentenceStart = block.start;
  let i = block.start;

  while (i < block.end) {
    const char = text.charAt(i);
    if (!TERMINATORS.has(char)) {
      i++;
      continue;
    }

    // Take the whole run of terminators ("?!", "...") and any closing quotes or brackets.
    let lastTerminator = i;
    while (lastTerminator + 1 < block.end && TERMINATORS.has(text.charAt(lastTerminator + 1))) {
      lastTerminator++;
    }
    let after = lastTerminator + 1;
    while (after < block.end && CLOSERS.has(text.charAt(after))) after++;

    if (isBoundary(text, block, i, lastTerminator, after, language)) {
      pushSegment(text, sentenceStart, after, segments);
      sentenceStart = after;
    }
    i = after;
  }
  pushSegment(text, sentenceStart, block.end, segments);
  return segments;
}

function isBoundary(
  text: string,
  block: Block,
  firstTerminator: number,
  lastTerminator: number,
  after: number,
  language: Language,
): boolean {
  if (after >= block.end) return true;
  // "3.14", "example.com", "z.B" — a terminator followed by a non-space is inside a token.
  if (!/\s/.test(text.charAt(after))) return false;

  let next = after;
  while (next < block.end && /\s/.test(text.charAt(next))) next++;
  if (next >= block.end) return true;
  const nextChar = text.charAt(next);

  // A lowercase word after any terminator continues the sentence ("Yahoo! is", "wait... then").
  if (LOWERCASE.test(nextChar)) return false;

  const singleDot = firstTerminator === lastTerminator && text.charAt(firstTerminator) === ".";
  if (!singleDot) return true;

  const token = tokenBefore(text, block.start, firstTerminator);
  const lower = token.toLowerCase();

  if (FINAL_ABBREVIATIONS.has(lower)) return true;
  if (ABBREVIATIONS.has(lower)) return false;
  if (NUMBER_ABBREVIATIONS.has(lower) && DIGIT.test(nextChar)) return false;
  // Initials and dotted abbreviations: "J. Smith", "e.g.", "z. B.", "U.S."
  if (/^\p{L}$/u.test(token) || DOTTED_INITIALS.test(token)) return false;
  // German ordinals: "am 3. Mai", "im 19. Jahrhundert".
  if (language === "de" && /^\d{1,2}$/.test(token)) return false;

  return true;
}

/** The token immediately before position `end`, stopping at whitespace or an opening bracket. */
function tokenBefore(text: string, blockStart: number, end: number): string {
  let start = end;
  while (start > blockStart && !/[\s([{"“„'‘«»]/.test(text.charAt(start - 1))) start--;
  return text.slice(start, end);
}

function pushSegment(text: string, from: number, to: number, out: Segment[]): void {
  let start = from;
  let end = to;
  while (start < end && /\s/.test(text.charAt(start))) start++;
  while (end > start && /\s/.test(text.charAt(end - 1))) end--;
  if (start === end) return;
  const slice = text.slice(start, end);
  // Skip leftovers made only of punctuation, such as a stray "—".
  if (!/[\p{L}\p{N}]/u.test(slice)) return;
  out.push({ start, end, text: slice });
}

const META_PHRASES =
  /^(?:here(?:'s| is| are)|sure\b|certainly\b|of course\b|great question|good question|i hope|hope this helps|let me know|let me|feel free|thanks\b|thank you|hier (?:ist|sind)|gerne\b|natürlich\b|klar\b|ich hoffe|danke\b|vielen dank|viel spaß|viel erfolg|have fun|good luck)/i;

/** Whether a sentence states something that could be checked against sources. */
export function isCheckable(sentence: string): boolean {
  const text = sentence.trim();
  if (text.endsWith("?") || text.endsWith(":")) return false;
  const hasDigit = DIGIT.test(text);
  const words = text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  if (words < 3 && !hasDigit) return false;
  if (!hasDigit && words <= 12 && META_PHRASES.test(text)) return false;
  return true;
}
