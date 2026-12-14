import type { ProvenanceResult } from "@wherefromtech/core";
import data from "./gallery.json";

export type GalleryItem = {
  id: string;
  title: string;
  blurb: string;
  language: "en" | "de";
  labelledBy: "model" | "hand";
  sources: { id: string; title?: string; url?: string; text: string }[];
  result: ProvenanceResult;
};

export const gallery = data as GalleryItem[];

/** A model name for display: drops the adapter prefix, e.g. "openai-compatible:". */
export const modelName = (model: string) => model.replace(/^[a-z-]+:(?=.)/, "");
