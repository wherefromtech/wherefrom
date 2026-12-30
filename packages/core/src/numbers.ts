/**
 * Reads the numbers and dates in a text, so a claim can be compared with its evidence in code:
 * digits in English and German notation, scales ("1.2 million", "3 Mrd."), spelled-out numbers
 * ("four", "einundzwanzig") and dates in the common formats.
 */

export type NumberMention = {
  /** The characters as written, e.g. `1.2 million`. */
  token: string;
  /** Every value the token could mean, as strings. */
  values: Set<string>;
  /** Written as a word rather than in digits. */
  spelled: boolean;
};

/** A date, or as much of one as the text gives. Ambiguous dates have several options. */
export type DateMention = { token: string; options: DateParts[] };
type DateParts = { y?: number; m?: number; d?: number };

export type Quantities = { numbers: NumberMention[]; dates: DateMention[] };

const DIGITS = /\d+(?:[.,\u202f\u00a0\u2009']\d+)*/g;

/**
 * All the values a number token could mean, so "1,000" (English), "1.000" (German) and "1000"
 * match each other, and "3.5" matches "3,5".
 */
export function numberReadings(token: string): Set<string> {
  const readings = new Set<string>();
  const add = (value: number) => {
    if (Number.isFinite(value)) readings.add(String(value));
  };
  // Thin spaces, no-break spaces and apostrophes only ever group thousands.
  const plain = /^\d{1,3}([\u202f\u00a0\u2009']\d{3})+([.,]\d+)?$/.test(token)
    ? token.replace(/[\u202f\u00a0\u2009']/g, "")
    : token;

  if (/^\d+$/.test(plain)) add(Number(plain));
  // Dot or comma as decimal mark: "3.5", "3,5".
  if (/^\d+[.,]\d+$/.test(plain)) add(Number(plain.replace(",", ".")));
  // English thousands: "1,000", "12,500.75".
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(plain)) add(Number(plain.replace(/,/g, "")));
  // German thousands: "1.000", "12.500,75".
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(plain)) {
    add(Number(plain.replace(/\./g, "").replace(",", ".")));
  }
  if (readings.size === 0) readings.add(plain);
  return readings;
}

/* ---------- Scales ---------- */

const SCALE_WORDS: Record<string, number> = {
  hundred: 1e2,
  thousand: 1e3,
  tausend: 1e3,
  tsd: 1e3,
  million: 1e6,
  millions: 1e6,
  millionen: 1e6,
  mio: 1e6,
  mn: 1e6,
  billion: 1e9,
  billions: 1e9,
  bn: 1e9,
  milliarde: 1e9,
  milliarden: 1e9,
  mrd: 1e9,
  trillion: 1e12,
  trillions: 1e12,
  billionen: 1e12,
};
const SCALE_PATTERN = Object.keys(SCALE_WORDS)
  .sort((a, b) => b.length - a.length)
  .join("|");
const SCALE_AFTER = new RegExp(`^[\\s\\u00a0\\u202f-]?(${SCALE_PATTERN})\\b\\.?`, "i");
/** "in million euros", "(Mio. €)": a scale that belongs to numbers elsewhere, as in tables. */
const LOOSE_SCALE = new RegExp(
  `(?:\\bin|\\()\\s*(?:€|\\$|£|eur|usd)?\\s*(${SCALE_PATTERN})\\b`,
  "gi",
);

/** What a scale word multiplies by. "Billion" is 10⁹ in English and 10¹² in German. */
function scaleFactors(word: string): number[] {
  const factor = SCALE_WORDS[word.toLowerCase()];
  if (factor === undefined) return [];
  return word === "Billion" ? [1e9, 1e12] : [factor];
}

function scaled(values: Iterable<string>, factors: number[]): Set<string> {
  const out = new Set<string>();
  for (const value of values) {
    for (const factor of factors) out.add(text(Number(value) * factor));
  }
  return out;
}

/** Drops floating-point noise: 1.1 × 1,000,000 is 1100000, not 1100000.0000000001. */
function text(value: number): string {
  return String(Number(value.toPrecision(12)));
}

/* ---------- Spelled-out numbers ---------- */

const EN_UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};
const EN_TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
const DE_UNITS: Record<string, number> = {
  null: 0,
  ein: 1,
  eins: 1,
  zwei: 2,
  zwo: 2,
  drei: 3,
  vier: 4,
  fünf: 5,
  sechs: 6,
  sieben: 7,
  acht: 8,
  neun: 9,
  zehn: 10,
  elf: 11,
  zwölf: 12,
  dreizehn: 13,
  vierzehn: 14,
  fünfzehn: 15,
  sechzehn: 16,
  siebzehn: 17,
  achtzehn: 18,
  neunzehn: 19,
};
const DE_TENS: Record<string, number> = {
  zwanzig: 20,
  dreißig: 30,
  dreissig: 30,
  vierzig: 40,
  fünfzig: 50,
  sechzig: 60,
  siebzig: 70,
  achtzig: 80,
  neunzig: 90,
};
/** Words that count as evidence for a number but are too ambiguous to demand evidence for. */
const EVIDENCE_ONLY: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  ein: 1,
  eine: 1,
  einen: 1,
  einem: 1,
  einer: 1,
  eines: 1,
  half: 0.5,
  halb: 0.5,
  halbe: 0.5,
  halben: 0.5,
  halber: 0.5,
  halbes: 0.5,
  dozen: 12,
  dutzend: 12,
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  erste: 1,
  ersten: 1,
  zweite: 2,
  zweiten: 2,
  dritte: 3,
  dritten: 3,
  vierte: 4,
  vierten: 4,
  fünfte: 5,
  fünften: 5,
  once: 1,
  twice: 2,
  einmal: 1,
  zweimal: 2,
  dreimal: 3,
};

/** Reads a German number word written as one: "einundzwanzig", "hundertzwanzig", "zweitausend". */
export function germanNumber(word: string): number | undefined {
  const w = word.toLowerCase();
  if (w === "anderthalb" || w === "eineinhalb") return 1.5;
  if (w.endsWith("einhalb")) {
    const whole = germanNumber(w.slice(0, -"einhalb".length));
    return whole === undefined ? undefined : whole + 0.5;
  }
  if (Object.hasOwn(DE_UNITS, w)) return DE_UNITS[w];
  if (Object.hasOwn(DE_TENS, w)) return DE_TENS[w];
  for (const [part, factor] of [
    ["tausend", 1000],
    ["hundert", 100],
  ] as const) {
    const at = w.indexOf(part);
    if (at === -1) continue;
    const before = at === 0 ? 1 : germanNumber(w.slice(0, at));
    const tail = w.slice(at + part.length).replace(/^und/, "");
    const after = tail === "" ? 0 : germanNumber(tail);
    if (before === undefined || after === undefined || before >= 1000 || after >= factor) {
      return undefined;
    }
    return before * factor + after;
  }
  const compound = /^(.+?)und(.+)$/.exec(w);
  if (compound) {
    const unit = DE_UNITS[compound[1] as string];
    const ten = DE_TENS[compound[2] as string];
    if (unit !== undefined && unit > 0 && unit < 10 && ten !== undefined) return ten + unit;
  }
  return undefined;
}

type Word = { text: string; start: number; end: number };

/** Spelled-out numbers, in order. "a hundred and twenty" and "nine out of ten" read as said. */
function readWords(source: string): { mentions: NumberMention[]; evidenceOnly: Set<string> } {
  const words: Word[] = [...source.matchAll(/\p{L}+/gu)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  const mentions: NumberMention[] = [];
  const evidenceOnly = new Set<string>();
  const joined = (i: number) => {
    const from = words[i - 1];
    const to = words[i];
    return !!from && !!to && /^[\s-]+$/.test(source.slice(from.end, to.start));
  };
  const lower = (i: number) => words[i]?.text.toLowerCase() ?? "";

  let i = 0;
  while (i < words.length) {
    const start = i;
    let total = 0;
    let current = 0;
    let seen = false;
    /** The size of the last part added: only a smaller part may follow ("twenty" then "one"). */
    let last = Number.POSITIVE_INFINITY;

    const first = lower(i);
    if ((first === "a" || first === "an") && joined(i + 1)) {
      const next = SCALE_WORDS[lower(i + 1)];
      if (next !== undefined) {
        current = 1;
        seen = true;
        i++;
      }
    }

    while (i < words.length && (i === start || joined(i))) {
      const w = lower(i);
      const unit = Object.hasOwn(EN_UNITS, w) ? EN_UNITS[w] : undefined;
      const ten = Object.hasOwn(EN_TENS, w) ? EN_TENS[w] : undefined;
      const scale = SCALE_WORDS[w];
      if (unit !== undefined && last > 19) {
        if (last === 20 && unit > 9) break;
        current += unit;
        last = unit === 0 ? 0 : Math.min(unit, 19);
      } else if (ten !== undefined && last >= 100) {
        current += ten;
        last = 20;
      } else if (scale !== undefined && seen) {
        if (scale === 100) {
          current *= 100;
        } else {
          total += current * scale;
          current = 0;
        }
        last = scale;
      } else if (w === "and" && last >= 100 && last !== Number.POSITIVE_INFINITY && joined(i + 1)) {
        const next = lower(i + 1);
        if (!Object.hasOwn(EN_UNITS, next) && !Object.hasOwn(EN_TENS, next)) break;
        i++;
        continue;
      } else {
        const german = seen ? undefined : germanNumber(w);
        if (german === undefined) break;
        current = german;
        last = 0;
        i++;
        seen = true;
        if (joined(i) && (SCALE_WORDS[lower(i)] ?? 0) >= 1000) {
          total = current * (SCALE_WORDS[lower(i)] as number);
          current = 0;
          i++;
        }
        break;
      }
      seen = true;
      i++;
    }

    if (!seen) {
      if (Object.hasOwn(EVIDENCE_ONLY, first)) evidenceOnly.add(String(EVIDENCE_ONLY[first]));
      i = start + 1;
      continue;
    }

    // "two and a half"
    if (lower(i) === "and" && lower(i + 1) === "a" && lower(i + 2) === "half") {
      current += 0.5;
      i += 3;
    }
    const value = total + current;
    const token = source.slice((words[start] as Word).start, (words[i - 1] as Word).end);
    // "one of the towns", "ein Verbund": usually not a count, so nothing to demand evidence for.
    if (value <= 1) evidenceOnly.add(text(value));
    else mentions.push({ token, values: new Set([text(value)]), spelled: true });
  }
  return { mentions, evidenceOnly };
}

/* ---------- Dates ---------- */

const MONTHS: Record<string, number> = {};
for (const [index, names] of [
  "january jan januar jänner",
  "february feb februar",
  "march mar märz",
  "april apr",
  "may mai",
  "june jun juni",
  "july jul juli",
  "august aug",
  "september sep sept",
  "october oct oktober okt",
  "november nov",
  "december dec dezember dez",
].entries()) {
  for (const name of names.split(" ")) MONTHS[name] = index + 1;
}
const MONTH = `(${Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join("|")})(?!\\p{L})\\.?`;
const DAY = "(\\d{1,2})(?:st|nd|rd|th|\\.)?";
const YEAR = "((?:1\\d|20|21)\\d{2})(?!\\d)";

type DateRule = [RegExp, (m: RegExpMatchArray) => DateParts[]];
const int = (digits: string | undefined) => Number(digits);
const month = (name: string | undefined) => MONTHS[(name ?? "").toLowerCase()] as number;
const DATE_RULES: DateRule[] = [
  // 2018-05-25
  [/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/gu, (m) => [{ y: int(m[1]), m: int(m[2]), d: int(m[3]) }]],
  // 25.05.2018, 25. 5. 2018
  [
    /(?<![\d.])(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})(?!\d)/gu,
    (m) => [{ y: int(m[3]), m: int(m[2]), d: int(m[1]) }],
  ],
  // 25/05/2018 or 05/25/2018
  [
    /(?<!\d)(\d{1,2})\/(\d{1,2})\/(\d{4})(?!\d)/gu,
    (m) => [
      { y: int(m[3]), m: int(m[2]), d: int(m[1]) },
      { y: int(m[3]), m: int(m[1]), d: int(m[2]) },
    ],
  ],
  // 25 May 2018, 25th of May, 25. Mai 2018
  [
    new RegExp(`(?<![\\d.,])${DAY}\\s(?:of\\s)?${MONTH}(?:,?\\s${YEAR})?`, "giu"),
    (m) => [{ d: int(m[1]), m: month(m[2]), ...(m[3] ? { y: int(m[3]) } : {}) }],
  ],
  // May 25, 2018
  [
    new RegExp(`(?<!\\p{L})${MONTH}\\s(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,?\\s${YEAR})?`, "giu"),
    (m) => [{ d: int(m[2]), m: month(m[1]), ...(m[3] ? { y: int(m[3]) } : {}) }],
  ],
  // May 2018
  [new RegExp(`(?<!\\p{L})${MONTH},?\\s${YEAR}`, "giu"), (m) => [{ m: month(m[1]), y: int(m[2]) }]],
  // in June, seit Juni. Short forms and "may" are left out: too easily something else.
  [
    /(?<!\p{L})(?:in|on|since|by|until|from|to|during|early|late|mid|im|seit|bis|ab|anfang|mitte|ende)[\s-](january|january|februar|february|march|april|june|july|august|september|october|november|december|januar|märz|mai|juni|juli|oktober|dezember)(?!\p{L})/giu,
    (m) => [{ m: month(m[1]) }],
  ],
];

const plausible = (p: DateParts) =>
  (p.m === undefined || (p.m >= 1 && p.m <= 12)) && (p.d === undefined || (p.d >= 1 && p.d <= 31));

/* ---------- Reading and comparing ---------- */

/** Citation markers, links and footnotes carry digits that say nothing about the claim. */
function withoutMarkers(source: string): string {
  const blank = (match: string) => " ".repeat(match.length);
  return source
    .replace(/\[\^?\d+(?:\s*[,–-]\s*\d+)*\](?!\()/g, blank)
    .replace(/\]\([^)\s]*\)/g, blank)
    .replace(/https?:\/\/\S+/g, blank);
}

export function readQuantities(source: string): Quantities & { evidence: Set<string> } {
  let rest = withoutMarkers(source);
  const dates: DateMention[] = [];
  const evidence = new Set<string>();

  for (const [pattern, read] of DATE_RULES) {
    rest = rest.replace(pattern, (...args) => {
      const groups = args.slice(0, -2) as unknown as RegExpMatchArray;
      const token = args[0] as string;
      const options = read(groups).filter(plausible);
      if (options.length === 0) return token;
      dates.push({ token: token.trim(), options });
      for (const option of options) {
        if (option.y !== undefined) evidence.add(String(option.y));
        if (option.d !== undefined) evidence.add(String(option.d));
      }
      return " ".repeat(token.length);
    });
  }

  const numbers: NumberMention[] = [];
  let withoutDigits = rest;
  for (const m of rest.matchAll(DIGITS)) {
    const readings = numberReadings(m[0]);
    const after = rest.slice(m.index + m[0].length);
    const scale = SCALE_AFTER.exec(after);
    let token = m[0];
    let values = readings;
    if (scale) {
      token += scale[0];
      values = scaled(readings, scaleFactors(scale[1] as string));
    } else if (/^[kK](?![\p{L}\p{N}])/u.test(after)) {
      token += after.charAt(0);
      values = scaled(readings, [1e3]);
    } else if (/^M(?![\p{L}\p{N}])/u.test(after)) {
      token += "M";
      values = new Set([...readings, ...scaled(readings, [1e6])]);
    }
    numbers.push({ token: token.trim(), values, spelled: false });
    withoutDigits =
      withoutDigits.slice(0, m.index) +
      "#".repeat(token.length) +
      withoutDigits.slice(m.index + token.length);
  }

  const { mentions, evidenceOnly } = readWords(withoutDigits);
  numbers.push(...mentions);
  for (const value of evidenceOnly) evidence.add(value);
  for (const n of numbers) for (const value of n.values) evidence.add(value);

  // A table headed "Revenue (million €)" states 1.2 million when it says 1.2.
  const plain = [...evidence];
  for (const m of source.matchAll(LOOSE_SCALE)) {
    for (const value of scaled(plain, scaleFactors(m[1] as string))) evidence.add(value);
  }
  return { numbers, dates, evidence };
}

/** Whether the evidence states this date, or states a fuller one that includes it. */
function dateStated(claim: DateMention, dates: DateMention[], values: Set<string>): boolean {
  return claim.options.some((c) =>
    dates.some((mention) =>
      mention.options.some((e) => {
        if (c.m !== e.m) return false;
        if (c.y !== undefined && c.y !== e.y && !(e.y === undefined && values.has(String(c.y)))) {
          return false;
        }
        return c.d === undefined || c.d === e.d || (e.d === undefined && values.has(String(c.d)));
      }),
    ),
  );
}

export type EvidenceText = {
  /** The words quoted as evidence. */
  quotes: string;
  /** The full sentences those quotes come from. */
  sentences: string;
  /** The full passages those sentences come from. */
  passages: string;
};

/**
 * The numbers and dates in a claim that its evidence doesn't back.
 *
 * - A number stated in the quotes is fine.
 * - One found only in the rest of the sentence or passage is fine too, unless the quotes give a
 *   different number that the claim leaves out: "set up in 1366" against the quote "set up in
 *   1404" is a swap, even when 1366 appears later on.
 * - A spelled-out number is reported only when the evidence gives a different one. Small counts
 *   are often right without being stated ("its two plants", after a list of both).
 */
export function unsupportedNumbers(claimText: string, evidence: EvidenceText): string[] {
  const claim = readQuantities(claimText);
  const quotes = readQuantities(evidence.quotes);
  const sentences = readQuantities(evidence.sentences);
  const passages = readQuantities(evidence.passages);

  const overlaps = (a: Set<string>, b: Set<string>) => [...a].some((value) => b.has(value));
  /** Numbers and dates the text gives that the claim doesn't mention. */
  const leftOut = (from: Quantities) =>
    from.numbers.some((n) => !overlaps(n.values, claim.evidence)) ||
    from.dates.some((d) => !dateStated(d, claim.dates, claim.evidence));
  const quotesDiffer = leftOut(quotes);
  const evidenceDiffers = quotesDiffer || leftOut(sentences);

  const missing: string[] = [];
  for (const date of claim.dates) {
    if (dateStated(date, quotes.dates, quotes.evidence)) continue;
    if (!quotesDiffer && dateStated(date, passages.dates, passages.evidence)) continue;
    missing.push(date.token);
  }
  for (const number of claim.numbers) {
    if (overlaps(number.values, quotes.evidence)) continue;
    const nearby = overlaps(number.values, passages.evidence);
    if (number.spelled ? nearby || !evidenceDiffers : nearby && !quotesDiffer) continue;
    missing.push(number.token);
  }
  return missing;
}
