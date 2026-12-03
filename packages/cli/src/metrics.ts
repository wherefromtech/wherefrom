import type { Label, ProvenanceResult } from "@wherefromtech/core";

export const EVAL_LABELS: readonly Label[] = ["sourced", "interpreted", "reasoning", "none"];

/** One hand-checked sentence of a test case. */
export type GoldClaim = {
  text: string;
  label: Label;
  /** Sources that support (or, for conflicts, contradict) the sentence. */
  sources?: string[];
};

/** One test case: an answer, the sources it was built from and its gold labels. */
export type EvalCase = {
  id: string;
  topic: string;
  language?: "en" | "de";
  /** True once a person has checked every gold label. */
  checked: boolean;
  answer: string;
  sources: { id: string; title?: string; url?: string; text: string }[];
  gold: GoldClaim[];
};

export type ClaimOutcome = {
  caseId: string;
  text: string;
  gold: Label;
  predicted: Label | "missing";
  goldSources: string[];
  citedSources: string[];
};

export type LabelScore = {
  label: Label;
  support: number;
  precision: number;
  recall: number;
  f1: number;
};

/** What a run was made with, so published results can be reproduced and compared. */
export type RunInfo = {
  /** ISO date and time the run finished. */
  date: string;
  provider: string;
  /** The model id as passed to `--model`. */
  model: string;
  /** Version of @wherefromtech/core that labelled the answers. */
  wherefrom: string;
  /** Version of the judge prompt. */
  prompt: string;
};

export type EvalReport = {
  model: string;
  run?: RunInfo;
  claims: number;
  cases: number;
  unchecked: number;
  unmatched: number;
  accuracy: number;
  macroF1: number;
  citationPrecision: number;
  perLabel: LabelScore[];
  confusion: Record<Label, Record<Label | "missing", number>>;
};

const key = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

/** Pairs each gold claim with the predicted claim that has the same text. */
export function matchCase(testCase: EvalCase, result: ProvenanceResult): ClaimOutcome[] {
  const predicted = new Map(result.claims.map((c) => [key(c.text), c]));
  return testCase.gold.map((gold) => {
    const claim = predicted.get(key(gold.text));
    return {
      caseId: testCase.id,
      text: gold.text,
      gold: gold.label,
      predicted: claim ? claim.label : "missing",
      goldSources: gold.sources ?? [],
      citedSources: claim ? [...new Set(claim.evidence.map((e) => e.sourceId))] : [],
    };
  });
}

/**
 * Precision, recall and F1 per label, macro-F1 over the labels that occur in the gold set,
 * and citation precision: the share of cited sources that the gold label lists as support.
 */
export function score(model: string, cases: EvalCase[], outcomes: ClaimOutcome[]): EvalReport {
  const confusion = Object.fromEntries(
    EVAL_LABELS.map((g) => [g, Object.fromEntries([...EVAL_LABELS, "missing"].map((p) => [p, 0]))]),
  ) as EvalReport["confusion"];
  for (const o of outcomes) confusion[o.gold][o.predicted]++;

  const perLabel: LabelScore[] = EVAL_LABELS.map((label) => {
    const tp = outcomes.filter((o) => o.gold === label && o.predicted === label).length;
    const fp = outcomes.filter((o) => o.gold !== label && o.predicted === label).length;
    const fn = outcomes.filter((o) => o.gold === label && o.predicted !== label).length;
    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
    return { label, support: tp + fn, precision, recall, f1 };
  });

  const present = perLabel.filter((s) => s.support > 0);
  const macroF1 = present.length ? present.reduce((sum, s) => sum + s.f1, 0) / present.length : 0;

  let cited = 0;
  let correct = 0;
  for (const o of outcomes) {
    if (o.goldSources.length === 0) continue;
    for (const source of o.citedSources) {
      cited++;
      if (o.goldSources.includes(source)) correct++;
    }
  }

  const matched = outcomes.filter((o) => o.predicted !== "missing");
  return {
    model,
    claims: outcomes.length,
    cases: cases.length,
    unchecked: cases.filter((c) => !c.checked).length,
    unmatched: outcomes.length - matched.length,
    accuracy: outcomes.length
      ? outcomes.filter((o) => o.gold === o.predicted).length / outcomes.length
      : 0,
    macroF1,
    citationPrecision: cited === 0 ? 0 : correct / cited,
    perLabel,
    confusion,
  };
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const LABEL_NAMES: Record<Label, string> = {
  sourced: "Sourced",
  interpreted: "Interpreted",
  reasoning: "AI reasoning",
  none: "None",
};

/** The results as a Markdown table, ready for the README and the Eval page. */
export function toMarkdown(report: EvalReport): string {
  const rows = report.perLabel
    .filter((s) => s.support > 0)
    .map(
      (s) =>
        `| ${LABEL_NAMES[s.label]} | ${s.support} | ${pct(s.precision)} | ${pct(s.recall)} | ${s.f1.toFixed(2)} |`,
    );
  const lines = [
    `**Model:** \`${report.model}\` · **Claims:** ${report.claims} in ${report.cases} cases`,
    "",
    "| Label | Claims | Precision | Recall | F1 |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...rows,
    "",
    `**Macro-F1:** ${report.macroF1.toFixed(2)} · **Accuracy:** ${pct(report.accuracy)} · **Citation precision:** ${pct(report.citationPrecision)}`,
  ];
  if (report.unchecked > 0) {
    lines.push(
      "",
      `> ${report.unchecked} of ${report.cases} cases still have draft labels that no person has checked.`,
    );
  }
  if (report.unmatched > 0) {
    lines.push(
      "",
      `> ${report.unmatched} gold sentences were split differently and count as misses.`,
    );
  }
  return lines.join("\n");
}
