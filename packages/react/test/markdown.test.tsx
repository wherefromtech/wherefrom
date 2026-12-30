// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type Label, type ProvenanceResult, splitAnswer } from "@wherefromtech/core";
import { afterEach, describe, expect, it } from "vitest";
import { ProvenanceText } from "../src/index";
import { parseInline, parseMarkdown, safeUrl } from "../src/markdown";

afterEach(cleanup);

/** Labels every checkable sentence of an answer, the way `labelAnswer` splits it. */
function labelled(answer: string, label: Label = "sourced"): ProvenanceResult {
  const claims = splitAnswer(answer).map(({ checkable, ...claim }) => ({
    ...claim,
    label: checkable ? label : ("none" as const),
    evidence: [],
    confidence: 0.9,
  }));
  return {
    answer,
    claims,
    summary: { sourced: 0, interpreted: 0, reasoning: 0, none: 0 },
    model: "fake",
    version: "0",
  };
}

const answer = `## Pricing overview

Our plan costs **€49 per month**. See the [price list](https://example.com/prices) for more.

- Unlimited users
- 10 GB storage
  - Backups *every night*

1. Sign up today
2. Pay with \`card\` later

| Plan | Price |
| --- | ---: |
| Basic | €19 |
| **Pro** | €49 |

> The plan was changed in 2024.

\`\`\`js
const x = 1; // **not bold**
\`\`\``;

const visible = (container: HTMLElement) => {
  const copy = container.querySelector(".wf-answer")?.cloneNode(true) as HTMLElement;
  for (const el of copy.querySelectorAll(".wf-mark, .wf-sr, .wf-link-out")) el.remove();
  return copy;
};

describe("a Markdown answer", () => {
  it("is shown formatted, without its Markdown characters", () => {
    const { container } = render(<ProvenanceText result={labelled(answer)} showLegend={false} />);
    const shown = visible(container);
    expect(shown.querySelector(".wf-heading")?.textContent).toBe("Pricing overview");
    expect(shown.querySelector("p strong")?.textContent).toBe("€49 per month");
    expect(shown.querySelectorAll("ul > li")).toHaveLength(3);
    expect(shown.querySelectorAll("ul ul > li")).toHaveLength(1);
    expect(shown.querySelectorAll("ol > li")).toHaveLength(2);
    expect(shown.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(shown.querySelector("blockquote p")).not.toBeNull();
    expect(shown.querySelector("pre")?.textContent).toBe("const x = 1; // **not bold**");
    shown.querySelector("pre")?.remove();
    expect(shown.textContent).not.toMatch(/[*`#|>[\]]/);
  });

  it("fits its headings into the page's outline without gaps", () => {
    const text = "## Top\n\nOne here now.\n\n#### Below\n\nTwo here now.";
    const { container, rerender } = render(<ProvenanceText answer={text} />);
    const outline = () =>
      [...container.querySelectorAll(".wf-heading")].map((h) => `${h.tagName} ${h.textContent}`);
    expect(outline()).toEqual(["H3 Top", "H4 Below"]);
    rerender(<ProvenanceText answer={text} headingLevel={2} />);
    expect(outline()).toEqual(["H2 Top", "H3 Below"]);
  });

  it("reads the same with and without labels", () => {
    const { container, rerender } = render(<ProvenanceText answer={answer} checking />);
    const before = visible(container).textContent;
    expect(screen.getByRole("status").textContent).toContain("Checking");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    rerender(<ProvenanceText result={labelled(answer)} />);
    expect(visible(container).textContent).toBe(before);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getAllByRole("button").length).toBeGreaterThan(5);
  });

  it("gives each table row one button and marks all its cells", async () => {
    render(<ProvenanceText result={labelled(answer, "reasoning")} />);
    const row = screen.getByRole("row", { name: /Pro/ });
    expect(within(row).getAllByRole("button")).toHaveLength(1);
    expect(row.querySelectorAll(".wf-claim[data-label='reasoning']")).toHaveLength(2);
    await userEvent.click(within(row).getByText("€49"));
    expect(within(row).getByRole("group", { name: "AI reasoning" })).toBeTruthy();
    await userEvent.click(within(row).getByText("€49"));
    expect(within(row).queryByRole("group")).toBeNull();
  });

  it("keeps links usable next to a labelled sentence, not inside its button", () => {
    render(<ProvenanceText result={labelled(answer)} />);
    const link = screen.getByRole("link", { name: "Open link: price list" });
    expect(link.getAttribute("href")).toBe("https://example.com/prices");
    expect(link.closest("[role=button]")).toBeNull();
  });

  it("shows the characters as they are with format=text", () => {
    const { container } = render(
      <ProvenanceText result={labelled(answer)} format="text" showLegend={false} />,
    );
    expect(visible(container).textContent).toBe(answer);
  });

  it("never turns HTML or script links into markup", () => {
    const { container } = render(
      <ProvenanceText
        result={labelled(
          '<img src=x onerror="alert(1)"> costs 5 euros. [Click](javascript:alert(1)) here now.',
        )}
      />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toContain("<img src=x");
  });
});

describe("parseInline", () => {
  const read = (text: string) =>
    parseInline(text, 0, text.length).map((l) => {
      const marks = Object.keys(l.style).join("+");
      return marks ? `${marks}(${l.text})` : l.text;
    });

  it("reads bold, italic, code and nesting", () => {
    expect(read("a **b *c* d** e")).toEqual([
      "a ",
      "strong(b )",
      "strong+em(c)",
      "strong( d)",
      " e",
    ]);
    expect(read("***both*** and __bold__ and _it_")).toEqual([
      "strong+em(both)",
      " and ",
      "strong(bold)",
      " and ",
      "em(it)",
    ]);
    expect(read("`a*b*` ~~old~~")).toEqual(["code(a*b*)", " ", "del(old)"]);
  });

  it("leaves lone and in-word signs alone", () => {
    for (const text of [
      "2 * 3 * 4",
      "snake_case_name",
      "**open",
      "5 ~ 6",
      "a * b",
      "`open",
      "[1] and [x]",
    ]) {
      expect(read(text).join("")).toBe(text);
    }
    expect(read("not \\*bold\\*").join("")).toBe("not *bold*");
  });

  it("reads links and bare addresses, without the full stop after them", () => {
    expect(read("See https://a.io/x_y_z. Then [b **c**](/d).")).toEqual([
      "See ",
      "href(https://a.io/x_y_z)",
      ". Then ",
      "href(b )",
      "href+strong(c)",
      ".",
    ]);
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl("//evil.example")).toBeUndefined();
    expect(safeUrl("mailto:a@b.c")).toBe("mailto:a@b.c");
  });
});

describe("parseMarkdown", () => {
  it("handles every prefix of an answer, as while it streams in", () => {
    for (let i = 0; i <= answer.length; i++) {
      expect(() => parseMarkdown(answer.slice(0, i))).not.toThrow();
    }
  });

  it("never loses a word or repeats one, whatever the mix of signs", () => {
    const parts = [
      "word",
      "**",
      "*",
      "_",
      "`",
      "```",
      "\n",
      "\n\n",
      "- ",
      "  - ",
      "1. ",
      "> ",
      "# ",
      "|",
      "| --- | --- |",
      " ",
      "[",
      "](",
      ")",
      "~~",
      "\\",
      "<br>",
      "    ",
    ];
    let seed = 7;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let round = 0; round < Number(process.env.FUZZ_ROUNDS ?? 800); round++) {
      let n = 0;
      const text = Array.from({ length: 14 }, () => {
        const part = parts[next(parts.length)] as string;
        return part === "word" ? `w${n++}x` : part;
      }).join("");
      const { container, unmount } = render(
        <ProvenanceText result={labelled(text)} showLegend={false} />,
      );
      const words = (visible(container).textContent ?? "").match(/w\d+x/g) ?? [];
      const shown = [...words].sort();
      // A link's address and the language after a code fence aren't shown; nothing may repeat.
      expect(new Set(shown).size, JSON.stringify(text)).toBe(shown.length);
      if (!/\]\(|```|~~~/.test(text)) {
        expect(shown, JSON.stringify(text)).toEqual((text.match(/w\d+x/g) ?? []).sort());
      }
      unmount();
    }
  }, 30_000);
});
