import type { Label } from "@wherefromtech/core";

export type Locale = "en" | "de";

export type Strings = {
  labels: Record<Label, string>;
  descriptions: Record<Label, string>;
  legendTitle: string;
  conflict: string;
  conflictLabel: string;
  noEvidence: string;
  openLink: string;
  /** For a link in the answer itself; `{text}` is its text. */
  openLinkTo: string;
  /** Shown while `checking` is set. */
  checking: string;
  close: string;
  whyLabel: string;
  panelHint: string;
  /** Texts for expert review. `{name}`, `{date}` and `{label}` are filled in. */
  review: {
    question: string;
    confirm: string;
    reject: string;
    correct: string;
    edit: string;
    save: string;
    cancel: string;
    verdict: string;
    rightLabel: string;
    note: string;
    you: string;
    confirmedBy: string;
    rejectedBy: string;
    changedBy: string;
    checked: string;
    srConfirmed: string;
    srRejected: string;
    srChanged: string;
  };
};

/** Overrides for any built-in string; review texts can be overridden one by one. */
export type StringOverrides = Partial<Omit<Strings, "review">> & {
  review?: Partial<Strings["review"]>;
};

export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

export const STRINGS: Record<Locale, Strings> = {
  en: {
    labels: {
      sourced: "Sourced",
      interpreted: "Interpreted",
      reasoning: "AI reasoning",
      none: "No claim",
    },
    descriptions: {
      sourced: "A source states this directly",
      interpreted: "Follows from the sources, not stated",
      reasoning: "No source supports this",
      none: "Nothing to check here",
    },
    legendTitle: "Where this answer comes from",
    conflict: "A source says something different.",
    conflictLabel: "Contradicted by a source",
    noEvidence: "No passage in the sources supports this sentence.",
    openLink: "Go to source",
    openLinkTo: "Open link: {text}",
    checking: "Checking this answer against its sources…",
    close: "Close",
    whyLabel: "Why",
    panelHint: "Point at, tap or tab to a marked sentence to see where it comes from.",
    review: {
      question: "Is this label right?",
      confirm: "Confirm",
      reject: "Reject",
      correct: "Correct",
      edit: "Change review",
      save: "Save",
      cancel: "Cancel",
      verdict: "Your review",
      rightLabel: "Right label",
      note: "Note (optional)",
      you: "you",
      confirmedBy: "Confirmed by {name}, {date}",
      rejectedBy: "Rejected by {name}, {date}",
      changedBy: "Changed from {label} by {name}, {date}",
      checked: "checked by an expert",
      srConfirmed: "confirmed by an expert",
      srRejected: "rejected by an expert",
      srChanged: "corrected by an expert",
    },
  },
  de: {
    labels: {
      sourced: "Belegt",
      interpreted: "Abgeleitet",
      reasoning: "KI-Schlussfolgerung",
      none: "Keine Aussage",
    },
    descriptions: {
      sourced: "Eine Quelle sagt das direkt",
      interpreted: "Folgt aus den Quellen, steht aber so in keiner",
      reasoning: "Keine Quelle stützt das",
      none: "Hier gibt es nichts zu prüfen",
    },
    legendTitle: "Woher diese Antwort stammt",
    conflict: "Eine Quelle sagt etwas anderes.",
    conflictLabel: "Widerspricht einer Quelle",
    noEvidence: "Keine Stelle in den Quellen stützt diesen Satz.",
    openLink: "Zur Quelle",
    openLinkTo: "Link öffnen: {text}",
    checking: "Antwort wird mit den Quellen abgeglichen…",
    close: "Schließen",
    whyLabel: "Warum",
    panelHint:
      "Zeige auf einen markierten Satz, tippe ihn an oder wähle ihn mit Tab, um zu sehen, woher er stammt.",
    review: {
      question: "Stimmt dieses Label?",
      confirm: "Bestätigen",
      reject: "Ablehnen",
      correct: "Korrigieren",
      edit: "Prüfung ändern",
      save: "Speichern",
      cancel: "Abbrechen",
      verdict: "Deine Prüfung",
      rightLabel: "Richtiges Label",
      note: "Notiz (optional)",
      you: "dir",
      confirmedBy: "Bestätigt von {name}, {date}",
      rejectedBy: "Abgelehnt von {name}, {date}",
      changedBy: "Vorher {label}, korrigiert von {name}, {date}",
      checked: "von Fachleuten geprüft",
      srConfirmed: "von Fachleuten bestätigt",
      srRejected: "von Fachleuten abgelehnt",
      srChanged: "von Fachleuten korrigiert",
    },
  },
};
