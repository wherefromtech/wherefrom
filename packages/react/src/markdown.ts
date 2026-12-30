/**
 * A small Markdown reader for AI answers. It keeps the position of every character, so a label
 * can be drawn over formatted text, which general-purpose renderers don't offer. It covers what
 * chat models write: paragraphs, headings, lists, bold, italic, code, links, quotes and tables.
 * HTML is shown as text and never interpreted.
 */

export type LeafStyle = {
  strong?: true;
  em?: true;
  del?: true;
  code?: true;
  href?: string;
};

/** A run of visible text and where it sits in the answer. */
export type Leaf = { start: number; end: number; text: string; style: LeafStyle; br?: true };

export type ListItem = { leaves: Leaf[]; children: MarkdownBlock[] };
export type MarkdownBlock =
  | { type: "paragraph"; leaves: Leaf[] }
  | { type: "heading"; level: number; leaves: Leaf[] }
  | { type: "list"; ordered: boolean; from: number; items: ListItem[] }
  | { type: "quote"; children: MarkdownBlock[] }
  | { type: "code"; text: string }
  | { type: "rule" }
  | { type: "table"; align: Align[]; header: Leaf[][]; rows: Leaf[][][] };
export type Align = "left" | "center" | "right" | undefined;

/** One line, without the indentation and quote marks that were already read. */
type Line = { start: number; end: number; indent: number };

const FENCE = /^(`{3,}|~{3,})/;
const HEADING = /^(#{1,6})[ \t]+/;
const RULE = /^(?:-[ \t]*){3,}$|^(?:\*[ \t]*){3,}$|^(?:_[ \t]*){3,}$/;
const ITEM = /^(?:([-*+•–])|(\d{1,3})[.)])[ \t]+/;
const QUOTE = /^>[ \t]?/;
const TABLE_RULE = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/;

export function parseMarkdown(text: string): MarkdownBlock[] {
  const lines: Line[] = [];
  for (let start = 0; start <= text.length; ) {
    const newline = text.indexOf("\n", start);
    const end = newline === -1 ? text.length : newline;
    lines.push(line(text, start, end));
    if (newline === -1) break;
    start = newline + 1;
  }
  return parseBlocks(text, lines);
}

/** A line with its surrounding whitespace set aside; `indent` counts a tab as four. */
function line(text: string, from: number, to: number): Line {
  let start = from;
  let end = to;
  let indent = 0;
  while (start < end && /[ \t]/.test(text.charAt(start))) {
    indent += text.charAt(start) === "\t" ? 4 : 1;
    start++;
  }
  while (end > start && /\s/.test(text.charAt(end - 1))) end--;
  return { start, end, indent };
}

function parseBlocks(text: string, lines: Line[]): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const at = (i: number) => {
    const l = lines[i];
    return l ? text.slice(l.start, l.end) : undefined;
  };

  let i = 0;
  while (i < lines.length) {
    const current = lines[i] as Line;
    const content = at(i) as string;
    if (content === "") {
      i++;
      continue;
    }

    const fence = FENCE.exec(content);
    if (fence) {
      let last = i + 1;
      while (last < lines.length && !at(last)?.startsWith(fence[1] as string)) last++;
      const body = lines.slice(i + 1, last);
      const strip = Math.min(
        current.indent,
        ...body.filter((l) => l.end > l.start).map((l) => l.indent),
      );
      blocks.push({
        type: "code",
        text: body
          .map((l) => " ".repeat(Math.max(0, l.indent - strip)) + text.slice(l.start, l.end))
          .join("\n"),
      });
      i = last + 1;
      continue;
    }

    const heading = HEADING.exec(content);
    if (heading) {
      const start = current.start + heading[0].length;
      const end = start + text.slice(start, current.end).replace(/[ \t]+#+$/, "").length;
      blocks.push({
        type: "heading",
        level: (heading[1] as string).length,
        leaves: parseInline(text, start, end),
      });
      i++;
      continue;
    }

    if (RULE.test(content)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }

    if (QUOTE.test(content)) {
      const inner: Line[] = [];
      for (; i < lines.length && QUOTE.test(at(i) as string); i++) {
        const l = lines[i] as Line;
        inner.push(line(text, l.start + 1, l.end));
      }
      blocks.push({ type: "quote", children: parseBlocks(text, inner) });
      continue;
    }

    const next = at(i + 1);
    if (content.includes("|") && next?.includes("|") && TABLE_RULE.test(next)) {
      const align = cells(text, lines[i + 1] as Line).map(({ start, end }): Align => {
        const rule = text.slice(start, end);
        const right = rule.endsWith(":");
        if (rule.startsWith(":")) return right ? "center" : "left";
        return right ? "right" : undefined;
      });
      const read = (l: Line) => cells(text, l).map((c) => parseInline(text, c.start, c.end));
      const header = read(current);
      const rows: Leaf[][][] = [];
      for (i += 2; at(i)?.includes("|"); i++) rows.push(read(lines[i] as Line));
      blocks.push({ type: "table", align, header, rows });
      continue;
    }

    if (ITEM.test(content)) {
      i = parseList(text, lines, i, blocks);
      continue;
    }

    // A paragraph runs until a blank line or the start of another kind of block.
    const first = i;
    i++;
    while (i < lines.length && at(i) !== "" && !startsBlock(at(i) as string, at(i + 1))) i++;
    blocks.push({ type: "paragraph", leaves: joinLines(text, lines.slice(first, i)) });
  }
  return blocks;
}

function startsBlock(content: string, next: string | undefined): boolean {
  return (
    FENCE.test(content) ||
    HEADING.test(content) ||
    RULE.test(content) ||
    QUOTE.test(content) ||
    ITEM.test(content) ||
    (content.includes("|") && !!next?.includes("|") && TABLE_RULE.test(next))
  );
}

/** Reads one list, with nested blocks by indentation. Returns the index of the line after it. */
function parseList(text: string, lines: Line[], from: number, out: MarkdownBlock[]): number {
  const marker = (l: Line) => ITEM.exec(text.slice(l.start, l.end));
  const head = marker(lines[from] as Line) as RegExpExecArray;
  const ordered = head[2] !== undefined;
  const indent = (lines[from] as Line).indent;
  const items: ListItem[] = [];

  let i = from;
  while (i < lines.length) {
    const l = lines[i] as Line;
    const m = marker(l);
    if (!m || l.indent > indent + 1 || l.indent < indent - 1 || (m[2] !== undefined) !== ordered)
      break;

    const own: Line[] = [{ ...l, start: l.start + m[0].length }];
    const nested: Line[] = [];
    i++;
    for (; i < lines.length; i++) {
      const follow = lines[i] as Line;
      const content = text.slice(follow.start, follow.end);
      if (content === "") {
        // A blank line ends the item unless what follows is indented under it.
        const after = lines.slice(i + 1).find((x) => x.end > x.start);
        if (!after || after.indent < indent + 2) break;
        nested.push(follow);
      } else if (
        follow.indent >= indent + 2 &&
        (nested.length > 0 || startsBlock(content, undefined))
      ) {
        nested.push(follow);
      } else if (nested.length === 0 && !startsBlock(content, undefined)) {
        own.push(follow);
      } else {
        break;
      }
    }
    items.push({ leaves: joinLines(text, own), children: parseBlocks(text, nested) });

    // Blank lines between two items don't end the list.
    let ahead = i;
    while (ahead < lines.length && (lines[ahead] as Line).end === (lines[ahead] as Line).start)
      ahead++;
    const next = lines[ahead];
    const nextMarker = next && marker(next);
    if (
      nextMarker &&
      Math.abs(next.indent - indent) <= 1 &&
      (nextMarker[2] !== undefined) === ordered
    ) {
      i = ahead;
    }
  }
  out.push({ type: "list", ordered, from: ordered ? Number(head[2]) : 1, items });
  return i;
}

/** Lines of one paragraph. Chat models mean a line break when they write one, so it's kept. */
function joinLines(text: string, lines: Line[]): Leaf[] {
  const first = lines[0];
  const last = lines[lines.length - 1];
  return first && last ? parseInline(text, first.start, last.end) : [];
}

/** The cells of a table row, trimmed, without the outer pipes. `\|` doesn't end a cell. */
function cells(text: string, row: Line): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let from = text.charAt(row.start) === "|" ? row.start + 1 : row.start;
  const push = (to: number) => {
    const { start, end } = line(text, from, to);
    out.push({ start, end });
  };
  for (let i = from; i < row.end; i++) {
    if (text.charAt(i) !== "|" || text.charAt(i - 1) === "\\") continue;
    push(i);
    from = i + 1;
  }
  if (from < row.end) push(row.end);
  return out;
}

const ESCAPABLE = /[\\`*_{}[\]()#+\-.!|~>]/;
const WORD = /[\p{L}\p{N}]/u;

/** Bold, italic, struck-through, code and links in a stretch of text. */
export function parseInline(
  text: string,
  start: number,
  end: number,
  style: LeafStyle = {},
): Leaf[] {
  const out: Leaf[] = [];
  let plainFrom = start;
  let i = start;
  const flush = () => {
    if (i > plainFrom)
      out.push({ start: plainFrom, end: i, text: text.slice(plainFrom, i), style });
  };
  const jump = (to: number) => {
    i = to;
    plainFrom = to;
  };
  /** The next `mark` that can close a run opened before `from`. */
  const closing = (mark: string, from: number): number => {
    for (
      let at = text.indexOf(mark, from);
      at !== -1 && at + mark.length <= end;
      at = text.indexOf(mark, at + 1)
    ) {
      if (at === from || /\s/.test(text.charAt(at - 1)) || text.charAt(at - 1) === "\\") continue;
      const sign = mark.charAt(0);
      if (mark.length === 1 && (text.charAt(at + 1) === sign || text.charAt(at - 1) === sign))
        continue;
      if (sign === "_" && at + mark.length < end && WORD.test(text.charAt(at + mark.length)))
        continue;
      return at;
    }
    return -1;
  };

  while (i < end) {
    const c = text.charAt(i);

    if (c === "\\" && i + 1 < end && ESCAPABLE.test(text.charAt(i + 1))) {
      flush();
      out.push({ start: i, end: i + 2, text: text.charAt(i + 1), style });
      jump(i + 2);
      continue;
    }

    if (c === "\n") {
      flush();
      out.push({ start: i, end: i + 1, text: "\n", style, br: true });
      let next = i + 1;
      while (next < end && /[ \t]/.test(text.charAt(next))) next++;
      jump(next);
      continue;
    }

    if (c === "<") {
      const tag = /^<br\s*\/?>/i.exec(text.slice(i, Math.min(end, i + 8)));
      const auto = tag ? null : /^<(https?:\/\/[^\s<>]+)>/.exec(text.slice(i, end));
      if (tag) {
        flush();
        out.push({ start: i, end: i + tag[0].length, text: "\n", style, br: true });
        jump(i + tag[0].length);
        continue;
      }
      if (auto) {
        const url = auto[1] as string;
        flush();
        out.push({
          start: i + 1,
          end: i + 1 + url.length,
          text: url,
          style: { ...style, href: url },
        });
        jump(i + auto[0].length);
        continue;
      }
    }

    if (c === "`") {
      const ticks = (/^`+/.exec(text.slice(i, end)) as RegExpExecArray)[0];
      const close = text.indexOf(ticks, i + ticks.length);
      if (close !== -1 && close + ticks.length <= end) {
        flush();
        const from = i + ticks.length;
        out.push({
          start: from,
          end: close,
          text: text.slice(from, close),
          style: { ...style, code: true },
        });
        jump(close + ticks.length);
        continue;
      }
    }

    const image = c === "!" && text.charAt(i + 1) === "[";
    if ((c === "[" || image) && !style.href) {
      const link =
        /^!?\[((?:[^[\]]|\[[^[\]]*\])*)\]\(\s*<?([^\s()<>]*(?:\([^\s()]*\)[^\s()<>]*)*)>?(?:\s+["'][^"'\n]*["'])?\s*\)/.exec(
          text.slice(i, end),
        );
      if (link) {
        flush();
        const from = i + (image ? 2 : 1);
        const href = image ? undefined : safeUrl(link[2] as string);
        out.push(
          ...parseInline(
            text,
            from,
            from + (link[1] as string).length,
            href ? { ...style, href } : style,
          ),
        );
        jump(i + link[0].length);
        continue;
      }
    }

    if (c === "h" && !style.href && (i === start || !WORD.test(text.charAt(i - 1)))) {
      const bare = /^https?:\/\/[^\s<>]+/.exec(text.slice(i, end));
      if (bare) {
        const url = bare[0].replace(/[.,;:!?)\]}'"*_]+$/, "");
        flush();
        out.push({ start: i, end: i + url.length, text: url, style: { ...style, href: url } });
        jump(i + url.length);
        continue;
      }
    }

    if (c === "*" || c === "_" || c === "~") {
      const run = (/^(?:\*+|_+|~+)/.exec(text.slice(i, end)) as RegExpExecArray)[0].length;
      const opens =
        !/\s/.test(text.charAt(i + run) || " ") &&
        i + run < end &&
        (c !== "_" || i === start || !WORD.test(text.charAt(i - 1)));
      const size = c === "~" ? (run === 2 ? 2 : 0) : run <= 3 ? run : 0;
      const close = opens && size > 0 ? closing(c.repeat(size), i + size) : -1;
      if (close !== -1) {
        flush();
        const added: LeafStyle =
          c === "~"
            ? { del: true }
            : size === 1
              ? { em: true }
              : size === 2
                ? { strong: true }
                : { strong: true, em: true };
        out.push(...parseInline(text, i + size, close, { ...style, ...added }));
        jump(close + size);
        continue;
      }
      i += run;
      continue;
    }
    i++;
  }
  flush();
  return out;
}

/** Web and mail addresses and links within the site; anything else, such as `javascript:`, is dropped. */
export function safeUrl(url: string): string | undefined {
  if (/^(?:https?:\/\/|mailto:)/i.test(url)) return url;
  return /^(?:[/#?]|\.{1,2}\/)/.test(url) && !url.startsWith("//") ? url : undefined;
}
