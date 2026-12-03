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
