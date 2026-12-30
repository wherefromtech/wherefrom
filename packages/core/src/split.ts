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

/** A code fence, opening or closing. */
const FENCE = /^[ \t]*(`{3,}|~{3,})/;
/** The line under a table's header: "|---|:---:|". */
const TABLE_RULE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

type BlockKind = "text" | "heading" | "item" | "code" | "header" | "row";
type Block = { start: number; end: number; kind: BlockKind };
/** A segment and the kind of Markdown block it came from. */
export type BlockSegment = Segment & { kind: BlockKind };

/**
 * Splits text into sentences and list items, with character offsets into the original text.
 * `text.slice(segment.start, segment.end) === segment.text` holds for every segment.
 */
export function splitSentences(text: string, options: SplitOptions = {}): Segment[] {
  return splitSegments(text, options).map(({ start, end, text }) => ({ start, end, text }));
}

/**
 * `splitSentences` for source documents: code is cut into lines, so a long code block doesn't
 * become one oversized passage.
 */
export function splitSource(text: string, options: SplitOptions = {}): Segment[] {
  return splitSegments(text, options).flatMap((segment) => {
    if (segment.kind !== "code") return [segment];
    const lines: Segment[] = [];
    let start = segment.start;
    for (const line of segment.text.split("\n")) {
      if (!FENCE.test(line)) pushSegment(text, start, start + line.length, lines);
      start += line.length + 1;
    }
    return lines;
  });
}

/** `splitSentences`, with the kind of block. Table rows and code blocks stay whole. */
function splitSegments(text: string, options: SplitOptions): BlockSegment[] {
  const language = resolveLanguage(options.language, text);
  const segments: BlockSegment[] = [];
  for (const block of splitBlocks(text)) {
    const whole = block.kind === "code" || block.kind === "row" || block.kind === "header";
    const parts: Segment[] = [];
    if (whole) pushSegment(text, block.start, block.end, parts);
    else parts.push(...splitBlock(text, block, language));
    for (const part of parts) segments.push({ ...part, kind: block.kind });
  }
  return segments;
}

/**
 * Splits an AI answer into claim candidates. Sentences with nothing to check
 * (questions, greetings, lead-ins such as "Here is what I found:", headings, code blocks and
 * the header of a table) are marked `checkable: false` and later labelled `none` without a
 * model call. Each row of a table is one claim.
 */
export function splitAnswer(answer: string, options: SplitOptions = {}): ClaimCandidate[] {
  return splitSegments(answer, options).map(({ start, end, text, kind }, index) => ({
    start,
    end,
    text,
    id: `c${index}`,
    checkable: isCheckableIn(text, kind),
  }));
}

function isCheckableIn(text: string, kind: BlockKind): boolean {
  if (kind === "code" || kind === "header") return false;
  // A heading names a topic, unless it carries a figure: "Revenue up 12% in 2024".
  if (kind === "heading") return DIGIT.test(text) && isCheckable(text);
  if (kind === "row")
    return text.split("|").filter((cell) => /[\p{L}\p{N}]/u.test(cell)).length > 1;
  // "Unlimited users" says something as a list item, though it's too short to as a sentence.
  if (kind === "item" && !/[?:]$/.test(text) && !META_PHRASES.test(text))
    return wordCount(text) > 1;
  return isCheckable(text);
}

const wordCount = (text: string) =>
  text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

/**
 * Breaks text into paragraphs, list items, headings, table rows and code blocks. Wrapped lines
 * stay in their block.
 */
function splitBlocks(text: string): Block[] {
  const lines: { start: number; end: number; text: string }[] = [];
  for (let start = 0; start <= text.length; ) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? text.length : newline;
    lines.push({ start, end, text: text.slice(start, end) });
    if (newline === -1) break;
    start = newline + 1;
  }

  const blocks: Block[] = [];
  let current: Block | null = null;
  const close = () => {
    if (current) blocks.push(current);
    current = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as (typeof lines)[number];
    const fence = FENCE.exec(line.text);
    if (fence) {
      close();
      const mark = fence[1] as string;
      let last = i + 1;
      while (last < lines.length && !lines[last]?.text.trimStart().startsWith(mark)) last++;
      const end = (lines[Math.min(last, lines.length - 1)] as typeof line).end;
      blocks.push({ start: line.start, end, kind: "code" });
      i = last;
      continue;
    }
    if (line.text.trim() === "") {
      close();
      continue;
    }
    if (line.text.includes("|") && isTableRule(lines[i + 1]?.text)) {
      close();
      blocks.push({ start: line.start, end: line.end, kind: "header" });
      i += 2;
      for (; lines[i]?.text.includes("|"); i++) {
        const row = lines[i] as typeof line;
        blocks.push({ start: row.start, end: row.end, kind: "row" });
      }
      i--;
      continue;
    }

    const marker = LINE_MARKER.exec(line.text);
    if (marker) {
      close();
      const sign = marker[0].trim();
      const kind = sign.startsWith("#") ? "heading" : sign === ">" ? "text" : "item";
      const block: Block = { start: line.start + marker[0].length, end: line.end, kind };
      // A heading is always exactly one line.
      if (kind === "heading") blocks.push(block);
      else current = block;
    } else if (current) {
      (current as Block).end = line.end;
    } else {
      current = { start: line.start, end: line.end, kind: "text" };
    }
  }
  close();
  return blocks;
}

function isTableRule(line: string | undefined): boolean {
  return !!line && line.includes("|") && TABLE_RULE.test(line);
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
  const words = wordCount(text);
  if (words < 3 && !hasDigit) return false;
  if (!hasDigit && words <= 12 && META_PHRASES.test(text)) return false;
  return true;
}
