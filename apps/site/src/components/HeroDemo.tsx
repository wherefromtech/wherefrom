import type { Claim, Label, ProvenanceResult } from "@wherefromtech/core";
import { ProvenanceText, type SourceInfo } from "@wherefromtech/react";
import {
  type ReactNode,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type Props = {
  result: ProvenanceResult;
  sources: (SourceInfo & { text: string })[];
};

type Phase = "static" | "stream" | "check" | "done";
type Thread = { id: string; label: Label; d: string; conflict: boolean };
type Segment = { start: number; text: string; claims: string[] };

const STREAM_MS = 200;
const CHECK_MS = 520;
const START_MS = 700;
const WIDE = "(min-width: 960px)";

const labelWord: Record<Label, string> = {
  sourced: "Sourced",
  interpreted: "Interpreted",
  reasoning: "AI reasoning",
  none: "",
};

/** Splits a source text into runs, each with the claims whose quotes cover it. */
function segments(text: string, sourceId: string, claims: Claim[]): Segment[] {
  const spans: { start: number; end: number; id: string }[] = [];
  for (const claim of claims) {
    for (const ev of claim.evidence) {
      if (ev.sourceId !== sourceId) continue;
      const start = text.indexOf(ev.quote);
      if (start >= 0) spans.push({ start, end: start + ev.quote.length, id: claim.id });
    }
  }
  const cuts = new Set([0, text.length]);
  for (const s of spans) {
    cuts.add(s.start);
    cuts.add(s.end);
  }
  const points = [...cuts].sort((a, b) => a - b);
  const out: Segment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i] as number;
    const b = points[i + 1] as number;
    const ids = spans.filter((s) => s.start <= a && s.end >= b).map((s) => s.id);
    out.push({ start: a, text: text.slice(a, b), claims: [...new Set(ids)] });
  }
  return out;
}

/**
 * The home page demo: the answer streams in, then each sentence is checked in turn and a thread
 * runs from it to the passage that backs it, or to "no source". Shows the finished state at once
 * for people who turn motion off, and without JavaScript.
 */
export default function HeroDemo({ result, sources }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("static");
  const [shown, setShown] = useState(0);
  const [checked, setChecked] = useState(0);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [active, setActive] = useState<string | null>(null);
  const timers = useRef<number[]>([]);

  const labelled = useMemo(() => result.claims.filter((c) => c.label !== "none"), [result]);
  const { cited, uncited } = useMemo(() => {
    const used = new Set(labelled.flatMap((c) => c.evidence.map((e) => e.sourceId)));
    return {
      cited: sources.filter((s) => used.has(s.id)),
      uncited: sources.filter((s) => !used.has(s.id)),
    };
  }, [labelled, sources]);
  const unitCount = useRef(0);

  const units = useCallback((): HTMLElement[] => {
    const answer = rootRef.current?.querySelector(".wf-answer");
    if (!answer) return [];
    return [...answer.children].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && (el.textContent ?? "").trim() !== "",
    );
  }, []);

  const clear = useCallback(() => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
  }, []);

  const play = useCallback(() => {
    clear();
    const count = units().length;
    unitCount.current = count;
    setShown(0);
    setChecked(0);
    setPhase("stream");
    const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    for (let i = 1; i <= count; i++) at(START_MS + i * STREAM_MS, () => setShown(i));
    const checkStart = START_MS + count * STREAM_MS + 450;
    at(checkStart - 50, () => setPhase("check"));
    for (let i = 1; i <= labelled.length; i++) at(checkStart + i * CHECK_MS, () => setChecked(i));
    at(checkStart + labelled.length * CHECK_MS + 350, () => setPhase("done"));
  }, [labelled.length, units, clear]);

  const finish = () => {
    clear();
    setShown(unitCount.current || units().length);
    setChecked(labelled.length);
    setPhase("done");
  };

  // Start once on load, or jump to the end for people who turn motion off.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(units().length);
      setChecked(labelled.length);
      setPhase("done");
    } else {
      play();
    }
    return clear;
  }, [play, labelled.length, units, clear]);

  // Mark which sentences are visible and checked; the component's own markup stays untouched.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const answer = root.querySelector(".wf-answer");
    if (!answer) return;
    const all = [...answer.children] as HTMLElement[];
    let unit = 0;
    for (const el of all) {
      const isUnit = (el.textContent ?? "").trim() !== "";
      if (isUnit) unit++;
      const visible = phase === "static" || phase === "done" || unit <= shown;
      el.toggleAttribute("data-shown", visible);
    }
    const done = phase === "static" || phase === "done" ? labelled.length : checked;
    labelled.forEach((claim, i) => {
      const holder = root.querySelector<HTMLElement>(
        `[data-claim-holder="${CSS.escape(claim.id)}"]`,
      );
      holder?.toggleAttribute("data-checked", i < done);
      holder?.toggleAttribute("data-current", phase === "check" && i === done - 1);
    });
    for (const mark of root.querySelectorAll<HTMLElement>(".live-src mark")) {
      const ids = (mark.dataset.claims ?? "").split(" ");
      const lit = labelled
        .slice(0, done)
        .filter((c) => ids.includes(c.id))
        .map((c) => c.label);
      if (lit.length) mark.dataset.lit = [...new Set(lit)].join(" ");
      else delete mark.dataset.lit;
    }
  }, [phase, shown, checked, labelled]);

  // Draw the threads from each sentence to its passage. Only on wide screens.
  const measure = useCallback(() => {
    const root = rootRef.current;
    const grid = root?.querySelector<HTMLElement>(".live-grid");
    if (!root || !grid || !window.matchMedia(WIDE).matches) {
      setThreads([]);
      return;
    }
    const box = grid.getBoundingClientRect();
    const answerBox = grid.querySelector(".live-answer")?.getBoundingClientRect();
    const srcBox = grid.querySelector(".live-sources")?.getBoundingClientRect();
    const none = grid.querySelector(".live-none")?.getBoundingClientRect();
    if (!answerBox || !srcBox) return;
    const px = answerBox.right - box.left + 14;
    const out: Thread[] = [];
    for (const claim of labelled) {
      const marks = root.querySelector(`[data-claim-holder="${CSS.escape(claim.id)}"] .wf-marks`);
      if (!marks) continue;
      const m = marks.getBoundingClientRect();
      const py = m.top + m.height / 2 - box.top;
      const target =
        root
          .querySelector(`.live-src mark[data-claims~="${CSS.escape(claim.id)}"]`)
          ?.getBoundingClientRect() ?? none;
      if (!target) continue;
      const qx = srcBox.left - box.left - 2;
      const qy = target.top + Math.min(target.height, 26) / 2 - box.top;
      const g = (qx - px) * 0.55;
      out.push({
        id: claim.id,
        label: claim.label,
        conflict: Boolean(claim.conflict),
        d: `M ${px.toFixed(1)} ${py.toFixed(1)} C ${(px + g).toFixed(1)} ${py.toFixed(1)}, ${(qx - g).toFixed(1)} ${qy.toFixed(1)}, ${qx.toFixed(1)} ${qy.toFixed(1)}`,
      });
    }
    setSize({ w: box.width, h: box.height });
    setThreads(out);
  }, [labelled]);

  useLayoutEffect(() => {
    measure();
    const grid = rootRef.current?.querySelector(".live-grid");
    if (!grid) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(grid);
    return () => observer.disconnect();
  }, [measure]);

  // Pointing at a sentence or a passage lights up the thread between them.
  const onPoint = (event: SyntheticEvent) => {
    if (phase !== "done") return;
    const el = event.target as HTMLElement;
    const holder = el.closest<HTMLElement>("[data-claim-holder]");
    const mark = el.closest<HTMLElement>(".live-src mark[data-claims]");
    setActive(holder?.dataset.claimHolder ?? mark?.dataset.claims?.split(" ")[0] ?? null);
  };

  const done = phase === "static" || phase === "done" ? labelled.length : checked;
  const current = phase === "check" ? labelled[checked - 1] : undefined;
  const counts = labelled.reduce<Record<string, number>>((acc, c) => {
    acc[c.label] = (acc[c.label] ?? 0) + 1;
    return acc;
  }, {});

  let status: ReactNode;
  if (phase === "stream")
    status = (
      <>
        Streaming answer · {Math.min(shown, unitCount.current)}/{unitCount.current}
      </>
    );
  else if (phase === "check")
    status = (
      <>
        Checking {Math.max(checked, 1)}/{labelled.length}
        {current ? <span data-label={current.label}> · {labelWord[current.label]}</span> : null}
      </>
    );
  else
    status = (
      <>
        Checked · <span data-label="sourced">{counts.sourced ?? 0} sourced</span> ·{" "}
        <span data-label="interpreted">{counts.interpreted ?? 0} interpreted</span> ·{" "}
        <span data-label="reasoning">{counts.reasoning ?? 0} AI reasoning</span>
      </>
    );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: pointing only highlights; nothing to operate.
    <div
      ref={rootRef}
      className="live"
      data-phase={phase}
      data-active={active ?? undefined}
      onMouseOver={onPoint}
      onFocus={onPoint}
      onMouseLeave={() => setActive(null)}
      onBlur={() => setActive(null)}
    >
      <div className="live-head">
        <span className="live-status" aria-hidden="true">
          <span className="live-dot" />
          {status}
        </span>
        <button
          type="button"
          className="live-replay"
          onClick={phase === "done" || phase === "static" ? play : finish}
        >
          {phase === "done" || phase === "static" ? "Replay" : "Skip"}
        </button>
      </div>
      <div className="live-grid">
        <div className="live-answer">
          <span className="live-tag">AI answer · Hanseatic League</span>
          <ProvenanceText result={result} sources={sources} cardMode="popover" />
          <span className="live-caret" aria-hidden="true" />
        </div>
        <div className="live-sources">
          {cited.map((source, i) => (
            <article className="live-src" key={source.id}>
              <span className="live-tag">
                Source {String(i + 1).padStart(2, "0")} · {source.title}
              </span>
              <p>
                {segments(source.text, source.id, labelled).map((seg) =>
                  seg.claims.length ? (
                    <mark key={seg.start} data-claims={seg.claims.join(" ")}>
                      {seg.text}
                    </mark>
                  ) : (
                    <span key={seg.start}>{seg.text}</span>
                  ),
                )}
              </p>
            </article>
          ))}
          {uncited.map((source, i) => (
            <article className="live-src live-src-unused" key={source.id}>
              <span className="live-tag">
                Source {String(cited.length + i + 1).padStart(2, "0")} · {source.title} · not used
              </span>
            </article>
          ))}
          <div className="live-none">
            <span className="live-tag">No source</span>
            <span>Sentences no passage backs end up here.</span>
          </div>
        </div>
        <svg
          className="live-threads"
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w || 1} ${size.h || 1}`}
          aria-hidden="true"
        >
          {threads.map((t) => {
            const index = labelled.findIndex((c) => c.id === t.id);
            return (
              <g
                key={t.id}
                data-label={t.label}
                data-on={index < done ? "" : undefined}
                data-active={active === t.id ? "" : undefined}
              >
                <path d={t.d} pathLength={1} />
                <circle r={3.5} cx={Number(t.d.split(" ")[1])} cy={Number(t.d.split(" ")[2])} />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
