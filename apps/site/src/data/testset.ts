import checked from "../../../../eval/checked.json";

/** The published test set: twelve answers, 122 sentences. */
export const totalCases = 12;
export const totalSentences = 122;
/** How many answers have had their gold labels checked by a person (`pnpm review`). */
export const checkedCases = (checked as string[]).length;
/** True once every gold label has been checked; the site's wording follows this. */
export const allChecked = checkedCases >= totalCases;
