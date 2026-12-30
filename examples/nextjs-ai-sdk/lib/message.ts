import type { ProvenanceResult } from "@wherefromtech/core";
import type { UIMessage } from "ai";

/** A chat message that carries its labels, once they are there. */
export type ChatMessage = UIMessage<
  never,
  {
    provenance: { result?: ProvenanceResult; error?: string };
  }
>;
