import { WherefromError } from "./errors";
import { splitSentences } from "./split";
import type { Language, Passage, Source } from "./types";

export type ChunkOptions = {
  /** Most sentences per passage. Default 3. */
  maxSentences?: number;
  /** A passage stops growing once it reaches this many characters. Default 400. */
  maxChars?: number;
  language?: Language | "auto";
};

/**
 * Cuts one source into passages of 1–3 sentences. Passages never cross a blank line,
 * so a heading or a new paragraph always starts a new passage.
 */
export function chunkSource(source: Source, options: ChunkOptions = {}): Passage[] {
  const maxSentences = options.maxSentences ?? 3;
  const maxChars = options.maxChars ?? 400;
  const sentences = splitSentences(source.text, { language: options.language ?? "auto" });
  const passages: Passage[] = [];

  let groupStart = -1;
  let groupEnd = -1;
  let count = 0;

  const flush = () => {
    if (count === 0) return;
    passages.push({
      id: `${source.id}#p${passages.length}`,
      sourceId: source.id,
      start: groupStart,
      end: groupEnd,
      text: source.text.slice(groupStart, groupEnd),
    });
    count = 0;
  };

  for (const sentence of sentences) {
    const gap = count > 0 ? source.text.slice(groupEnd, sentence.start) : "";
    const newParagraph = /\n[ \t]*\n/.test(gap);
    const tooLong = count > 0 && sentence.end - groupStart > maxChars;
    if (count > 0 && (newParagraph || count >= maxSentences || tooLong)) flush();

    if (count === 0) groupStart = sentence.start;
    groupEnd = sentence.end;
    count++;
  }
  flush();
  return passages;
}

/** Chunks every source. Source ids must be unique and non-empty. */
export function chunkSources(sources: Source[], options: ChunkOptions = {}): Passage[] {
  const seen = new Set<string>();
  const passages: Passage[] = [];
  for (const source of sources) {
    if (typeof source.id !== "string" || !source.id) {
      throw new WherefromError("Every source needs a non-empty string id.", "invalid_input");
    }
    if (typeof source.text !== "string") {
      throw new WherefromError(`Source "${source.id}" has no text.`, "invalid_input");
    }
    if (seen.has(source.id)) {
      throw new WherefromError(
        `Two sources share the id "${source.id}". Source ids must be unique.`,
        "invalid_input",
      );
    }
    seen.add(source.id);
    passages.push(...chunkSource(source, options));
  }
  return passages;
}
