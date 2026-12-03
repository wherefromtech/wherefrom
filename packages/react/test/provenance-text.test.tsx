// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ProvenanceResult } from "@wherefromtech/core";
import { afterEach, describe, expect, it } from "vitest";
import { ProvenanceText, useProvenance } from "../src/index";

afterEach(cleanup);

const answer =
  "Hi there. The plant opened in 2019. It is a mid-sized site. It runs on solar power.";
const at = (text: string) => {
  const start = answer.indexOf(text);
  return { start, end: start + text.length, text };
};

const result: ProvenanceResult = {
  answer,
  claims: [
    { id: "c0", ...at("Hi there."), label: "none", evidence: [], confidence: 1 },
    {
      id: "c1",
      ...at("The plant opened in 2019."),
      label: "sourced",
      evidence: [{ sourceId: "report", passageId: "report#p0", quote: "opened in 2019" }],
      rationale: "Stated directly.",
      confidence: 0.95,
    },
    {
      id: "c2",
      ...at("It is a mid-sized site."),
      label: "interpreted",
      evidence: [{ sourceId: "report", passageId: "report#p0", quote: "120 staff" }],
      confidence: 0.7,
    },
    {
      id: "c3",
      ...at("It runs on solar power."),
      label: "reasoning",
      evidence: [],
      confidence: 0.8,
    },
  ],
  summary: { sourced: 1, interpreted: 1, reasoning: 1, none: 1 },
  model: "fake",
  version: "0.1.0",
};

const sources = [{ id: "report", title: "Plant report", url: "https://example.com/report" }];

describe("ProvenanceText", () => {
  it("renders the whole answer unchanged", () => {
    const { container } = render(<ProvenanceText result={result} showLegend={false} />);
    const visible = container.querySelector(".wf-answer")?.cloneNode(true) as HTMLElement;
    for (const el of visible.querySelectorAll(".wf-mark, .wf-sr")) el.remove();
    expect(visible.textContent).toBe(answer);
  });

  it("marks labelled sentences as buttons with a text label for screen readers", () => {
    render(<ProvenanceText result={result} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual([
      "The plant opened in 2019. (Sourced)",
      "It is a mid-sized site. (Interpreted)",
      "It runs on solar power. (AI reasoning)",
    ]);
    expect(screen.getAllByText("(Sourced)", { exact: false })).toHaveLength(1);
    expect(screen.getAllByText("(AI reasoning)", { exact: false })).toHaveLength(1);
  });

  it("opens a card with the quote and a link to the source on click", async () => {
    const user = userEvent.setup();
    render(<ProvenanceText result={result} sources={sources} />);
    const sentence = screen.getByRole("button", { name: /^The plant opened in 2019\./ });
    expect(sentence.getAttribute("aria-expanded")).toBe("false");

    await user.click(sentence);
    expect(sentence.getAttribute("aria-expanded")).toBe("true");
    const card = screen.getByRole("group", { name: "Sourced" });
    expect(card.textContent).toContain("opened in 2019");
    expect(card.textContent).toContain("Plant report");
    expect(card.textContent).toContain("Why: Stated directly.");
  });

  it("opens with Enter and closes with Escape, returning focus", async () => {
    const user = userEvent.setup();
    const { container } = render(<ProvenanceText result={result} />);
    const sentence = screen.getByRole("button", { name: /^It runs on solar power\./ });
    sentence.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("group", { name: "AI reasoning" }).textContent).toContain(
      "No passage in the sources supports this sentence.",
    );
    await user.keyboard("{Escape}");
    expect(container.querySelector(".wf-card")).toBeNull();
    expect(document.activeElement).toBe(sentence);
  });

  it("shows a card on hover and hides it when the pointer leaves", () => {
    const { container } = render(<ProvenanceText result={result} />);
    const holder = container.querySelector('[data-claim-holder="c2"]') as HTMLElement;
    fireEvent.mouseEnter(holder);
    expect(screen.getByRole("group", { name: "Interpreted" })).toBeTruthy();
    fireEvent.mouseLeave(holder);
    expect(container.querySelector(".wf-card")).toBeNull();
  });

  it("closes a pinned card when the user taps outside it", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <div>
        <ProvenanceText result={result} />
        <p>outside</p>
      </div>,
    );
    await user.click(screen.getByRole("button", { name: /^It is a mid-sized site\./ }));
    expect(container.querySelector(".wf-card")).toBeTruthy();
    await act(async () => {
      await user.click(screen.getByText("outside"));
    });
    expect(container.querySelector(".wf-card")).toBeNull();
  });

  it("shows a legend with counts per label and a proportional bar", () => {
    const { container } = render(<ProvenanceText result={result} />);
    const legend = container.querySelector(".wf-legend") as HTMLElement;
    expect(legend.textContent).toContain("1Sourced");
    expect(legend.textContent).toContain("1Interpreted");
    expect(legend.textContent).toContain("1AI reasoning");
    expect(container.querySelectorAll(".wf-bar > span")).toHaveLength(3);
  });

  it("shows the quote inside its sentence, with the quote highlighted", async () => {
    const user = userEvent.setup();
    const withContext: ProvenanceResult = {
      ...result,
      claims: result.claims.map((c) =>
        c.id === "c1"
          ? {
              ...c,
              evidence: [
                {
                  sourceId: "report",
                  passageId: "report#p0",
                  quote: "opened in 2019",
                  context: { before: "The plant ", after: " with 120 staff." },
                },
              ],
            }
          : c,
      ),
    };
    const { container } = render(<ProvenanceText result={withContext} sources={sources} />);
    await user.click(screen.getByRole("button", { name: /^The plant opened in 2019\./ }));
    expect(container.querySelector(".wf-quote")?.textContent).toBe(
      "The plant opened in 2019 with 120 staff.",
    );
    expect(container.querySelector(".wf-match")?.textContent).toBe("opened in 2019");
    expect(screen.getByRole("link", { name: /Go to source/ }).getAttribute("href")).toBe(
      "https://example.com/report",
    );
  });

  it("can start with a card open and force a theme", () => {
    const { container } = render(<ProvenanceText result={result} initialOpen="c2" theme="dark" />);
    expect(screen.getByRole("group", { name: "Interpreted" })).toBeTruthy();
    expect(container.querySelector(".wf-root")?.getAttribute("data-wf-theme")).toBe("dark");
  });

  it("speaks German", async () => {
    const user = userEvent.setup();
    render(<ProvenanceText result={result} locale="de" />);
    expect(screen.getByText("Woher diese Antwort stammt")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^The plant opened in 2019\./ }));
    expect(screen.getByRole("group", { name: "Belegt" }).textContent).toContain(
      "Eine Quelle sagt das direkt",
    );
  });

  it("flags conflicts", async () => {
    const user = userEvent.setup();
    const conflicting: ProvenanceResult = {
      ...result,
      claims: result.claims.map((c) =>
        c.id === "c3"
          ? {
              ...c,
              conflict: true,
              evidence: [{ sourceId: "report", passageId: "report#p0", quote: "gas" }],
            }
          : c,
      ),
    };
    const { container } = render(<ProvenanceText result={conflicting} />);
    expect(container.querySelector('[data-conflict="true"]')).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^It runs on solar power\./ }));
    expect(screen.getByText("A source says something different.")).toBeTruthy();
  });
});

describe("panel mode", () => {
  it("shows a hint until a sentence is chosen, then keeps the last one", async () => {
    const user = userEvent.setup();
    const { container } = render(<ProvenanceText result={result} cardMode="panel" />);
    expect(container.querySelector(".wf-panel")?.textContent).toContain("Point at");
    await user.click(screen.getByRole("button", { name: /^It is a mid-sized site\./ }));
    expect(screen.getByRole("group", { name: "Interpreted" })).toBeTruthy();
    const holder = container.querySelector('[data-claim-holder="c3"]') as HTMLElement;
    fireEvent.mouseEnter(holder);
    fireEvent.mouseLeave(holder);
    expect(screen.getByRole("group", { name: "AI reasoning" })).toBeTruthy();
    expect(container.querySelector(".wf-claim .wf-card")).toBeNull();
  });
});

describe("useProvenance", () => {
  it("groups claims and computes shares of checkable claims", () => {
    const { result: hook } = renderHook(() => useProvenance(result));
    expect(hook.current.byLabel.sourced).toHaveLength(1);
    expect(hook.current.share.sourced).toBeCloseTo(1 / 3, 5);
    expect(hook.current.runs.map((r) => r.text).join("")).toBe(answer);
  });
});

describe("keyboard inside the card", () => {
  it("closes the card with Escape from its close button and returns focus to the sentence", async () => {
    const user = userEvent.setup();
    const { container } = render(<ProvenanceText result={result} />);
    const sentence = screen.getByRole("button", { name: /^The plant opened in 2019\./ });
    sentence.focus();
    await user.keyboard("{Enter}");
    await user.tab();
    expect(document.activeElement?.className).toBe("wf-close");
    await user.keyboard("{Escape}");
    expect(container.querySelector(".wf-card")).toBeNull();
    expect(document.activeElement).toBe(sentence);
  });

  it("names each sentence with its label for screen readers", () => {
    render(<ProvenanceText result={result} />);
    expect(
      screen.getByRole("button", { name: /^The plant opened in 2019\.\s*\(Sourced\)$/ }),
    ).toBeTruthy();
  });
});

describe("expert review", () => {
  const ana = { id: "ana", name: "Ana" };

  it("shows no review controls unless a reviewer is given", async () => {
    const user = userEvent.setup();
    render(<ProvenanceText result={result} />);
    await user.click(screen.getByRole("button", { name: /^The plant opened in 2019\./ }));
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
  });

  it("confirms a label in one click, reports it, and marks the sentence", async () => {
    const user = userEvent.setup();
    const saved: { review: unknown; reviews: unknown }[] = [];
    const { container } = render(
      <ProvenanceText
        result={result}
        reviewer={ana}
        onReview={(review, next) => saved.push({ review, reviews: next.reviews })}
      />,
    );
    await user.click(screen.getByRole("button", { name: /^The plant opened in 2019\./ }));
    await user.click(screen.getByRole("button", { name: /Confirm/ }));

    expect(saved).toHaveLength(1);
    expect(saved[0]?.review).toMatchObject({ claimId: "c1", verdict: "confirmed", reviewer: ana });
    expect(saved[0]?.reviews).toHaveLength(1);
    expect(container.querySelector('[data-claim-holder="c1"]')?.getAttribute("data-review")).toBe(
      "confirmed",
    );
    expect(screen.getByText(/Confirmed by you/)).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: /^The plant opened in 2019\.\s*\(Sourced, confirmed by an expert\)$/,
      }),
    ).toBeTruthy();
    expect(screen.getByText("checked by an expert")).toBeTruthy();
  });

  it("corrects a label with a note, and the sentence and counts follow the correction", async () => {
    const user = userEvent.setup();
    let last: ProvenanceResult | undefined;
    const { container } = render(
      <ProvenanceText result={result} reviewer={ana} onReview={(_, next) => (last = next)} />,
    );
    await user.click(screen.getByRole("button", { name: /^It runs on solar power\./ }));
    await user.click(screen.getByRole("button", { name: "Correct" }));
    await user.click(screen.getByRole("radio", { name: "Sourced" }));
    await user.type(screen.getByRole("textbox", { name: /Note/ }), "See the operator's site.");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(last?.reviews?.[0]).toMatchObject({
      claimId: "c3",
      verdict: "corrected",
      label: "sourced",
      note: "See the operator's site.",
    });
    expect(container.querySelector('[data-claim-holder="c3"]')?.getAttribute("data-label")).toBe(
      "sourced",
    );
    expect(screen.getByText(/Changed from AI reasoning by you/)).toBeTruthy();
    const counts = [...container.querySelectorAll(".wf-legend-item")].map((el) => el.textContent);
    expect(counts).toContain("2Sourced");
  });

  it("shows saved reviews from the result without a reviewer", async () => {
    const user = userEvent.setup();
    const withReview: ProvenanceResult = {
      ...result,
      reviews: [
        {
          claimId: "c2",
          verdict: "rejected",
          reviewer: { id: "ben", name: "Ben" },
          at: "2026-12-01T10:00:00Z",
        },
      ],
    };
    render(<ProvenanceText result={withReview} />);
    await user.click(screen.getByRole("button", { name: /^It is a mid-sized site\./ }));
    expect(screen.getByText(/Rejected by Ben/)).toBeTruthy();
  });

  it("speaks German", async () => {
    const user = userEvent.setup();
    render(<ProvenanceText result={result} locale="de" reviewer={ana} />);
    await user.click(screen.getByRole("button", { name: /^The plant opened in 2019\./ }));
    await user.click(screen.getByRole("button", { name: /Bestätigen/ }));
    expect(screen.getByText(/Bestätigt von dir/)).toBeTruthy();
  });
});
