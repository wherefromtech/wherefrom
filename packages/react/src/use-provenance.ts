import {
  type Claim,
  type Label,
  type ProvenanceResult,
  type ProvenanceRun,
  toRuns,
} from "@wherefromtech/core";
import { useMemo } from "react";

export type ProvenanceView = {
  claims: Claim[];
  summary: ProvenanceResult["summary"];
  /** The answer as labelled runs and the text between them, in order. */
  runs: ProvenanceRun[];
  /** Claims grouped by label. */
  byLabel: Record<Label, Claim[]>;
  /** Share of checkable claims (everything but `none`) per label, 0..1. */
  share: Record<Exclude<Label, "none">, number>;
};

/** Everything a custom UI needs to render a result, memoised. */
export function useProvenance(result: ProvenanceResult): ProvenanceView {
  return useMemo(() => provenanceView(result), [result]);
}

export function provenanceView(result: ProvenanceResult): ProvenanceView {
  const byLabel: Record<Label, Claim[]> = { sourced: [], interpreted: [], reasoning: [], none: [] };
  for (const claim of result.claims) byLabel[claim.label].push(claim);
  const checkable = result.claims.length - byLabel.none.length;
  const share = (label: Exclude<Label, "none">) =>
    checkable === 0 ? 0 : byLabel[label].length / checkable;
  return {
    claims: result.claims,
    summary: result.summary,
    runs: toRuns(result),
    byLabel,
    share: {
      sourced: share("sourced"),
      interpreted: share("interpreted"),
      reasoning: share("reasoning"),
    },
  };
}
