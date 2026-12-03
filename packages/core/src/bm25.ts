import { tokenize } from "./tokenize";
import type { Passage } from "./types";

export type Bm25Options = {
  /** Term-frequency saturation. Default 1.2. */
  k1?: number;
  /** Length normalisation, 0..1. Default 0.75. */
  b?: number;
};

export type ScoredPassage = {
  passage: Passage;
  score: number;
};

/**
 * Okapi BM25 over passages. Deterministic: equal scores keep the passages' original order.
 * No embeddings, no network, no dependencies.
 */
export class Bm25Index {
  private readonly passages: Passage[];
  private readonly termFrequencies: Map<string, number>[];
  private readonly lengths: number[];
  private readonly documentFrequency = new Map<string, number>();
  private readonly averageLength: number;
  private readonly k1: number;
  private readonly b: number;

  constructor(passages: Passage[], options: Bm25Options = {}) {
    this.passages = passages;
    this.k1 = options.k1 ?? 1.2;
    this.b = options.b ?? 0.75;
    this.termFrequencies = [];
    this.lengths = [];

    for (const passage of passages) {
      const tokens = tokenize(passage.text);
      const frequencies = new Map<string, number>();
      for (const token of tokens) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
      for (const term of frequencies.keys()) {
        this.documentFrequency.set(term, (this.documentFrequency.get(term) ?? 0) + 1);
      }
      this.termFrequencies.push(frequencies);
      this.lengths.push(tokens.length);
    }
    const total = this.lengths.reduce((sum, length) => sum + length, 0);
    this.averageLength = passages.length > 0 ? total / passages.length : 0;
  }

  get size(): number {
    return this.passages.length;
  }

  /** The best `topK` passages for a query, highest score first. Passages scoring 0 are left out. */
  search(query: string, topK = 5): ScoredPassage[] {
    const terms = [...new Set(tokenize(query))];
    if (terms.length === 0 || this.passages.length === 0) return [];

    const n = this.passages.length;
    const scored: { index: number; score: number }[] = [];

    this.passages.forEach((_, index) => {
      const frequencies = this.termFrequencies[index] as Map<string, number>;
      const length = this.lengths[index] as number;
      let score = 0;
      for (const term of terms) {
        const tf = frequencies.get(term);
        if (!tf) continue;
        const df = this.documentFrequency.get(term) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        const norm = this.averageLength > 0 ? length / this.averageLength : 1;
        score += idf * ((tf * (this.k1 + 1)) / (tf + this.k1 * (1 - this.b + this.b * norm)));
      }
      if (score > 0) scored.push({ index, score });
    });

    scored.sort((x, y) => y.score - x.score || x.index - y.index);
    return scored
      .slice(0, topK)
      .map(({ index, score }) => ({ passage: this.passages[index] as Passage, score }));
  }
}
