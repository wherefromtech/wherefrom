import type { ProvenanceResult } from "@wherefromtech/core";
import { ProvenanceText, type SourceInfo } from "@wherefromtech/react";

type Props = {
  result: ProvenanceResult;
  sources: SourceInfo[];
  locale?: "en" | "de";
  showLegend?: boolean;
  cardMode?: "popover" | "panel";
  initialOpen?: string;
};

/** One labelled answer, hydrated on the page so cards open on hover, tap and keyboard. */
export default function Example({
  result,
  sources,
  locale = "en",
  showLegend = true,
  cardMode = "popover",
  initialOpen,
}: Props) {
  return (
    <ProvenanceText
      result={result}
      sources={sources}
      locale={locale}
      showLegend={showLegend}
      cardMode={cardMode}
      {...(initialOpen ? { initialOpen } : {})}
    />
  );
}
