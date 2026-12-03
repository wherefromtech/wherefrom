import {
  addReview,
  type Claim,
  type Label,
  latestReview,
  type ProvenanceResult,
  type Review,
  reviewedLabel,
} from "@wherefromtech/core";
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Mark } from "./mark";
import { fill, type Locale, STRINGS, type StringOverrides, type Strings } from "./strings";
import { provenanceView } from "./use-provenance";

export type SourceInfo = { id: string; title?: string; url?: string };

export type ProvenanceTextProps = {
  /** A result from `labelAnswer`, or saved JSON of one. */
  result: ProvenanceResult;
  /** Titles and links for the source ids in the result's evidence. */
  sources?: SourceInfo[];
  locale?: Locale;
  /** Override any of the built-in strings. */
  strings?: StringOverrides;
  /** Show a legend with the share of each label. Default true. */
  showLegend?: boolean;
  /** `auto` (default) follows the page: a `data-theme` attribute, else the system setting. */
  theme?: "auto" | "light" | "dark";
  /** Claim id whose card starts open, for demos and docs. */
  initialOpen?: string;
  /**
   * `popover` (default): the card opens under the sentence. `panel`: the card sits in a column
   * beside the answer (below it on narrow screens), and stays on the last sentence chosen.
   */
  cardMode?: "popover" | "panel";
  /**
   * Turns on expert review: each card gets Confirm, Reject and Correct, and reviews are shown
   * on the sentence. Pass who is reviewing; reviews already in `result.reviews` are always shown.
   */
  reviewer?: Review["reviewer"];
  /** Called after every review with the review and the result including it, to save both. */
  onReview?: (review: Review, result: ProvenanceResult) => void;
  className?: string;
};

const SHOWN: Exclude<Label, "none">[] = ["sourced", "interpreted", "reasoning"];

/**
 * Renders an AI answer with every sentence marked by where it comes from. Each marked sentence
 * opens a card with the label, the supporting quote in context and its source, by hover,
 * click, tap or keyboard. Labels use a shape and a line style as well as colour.
 */
export function ProvenanceText({
  result,
  sources,
  locale = "en",
  strings,
  showLegend = true,
  theme = "auto",
  initialOpen,
  cardMode = "popover",
  reviewer,
  onReview,
  className,
}: ProvenanceTextProps) {
  const panel = cardMode === "panel";
  const t = useMemo<Strings>(
    () => ({
      ...STRINGS[locale],
      ...strings,
      review: { ...STRINGS[locale].review, ...strings?.review },
    }),
    [locale, strings],
  );
  const view = useMemo(() => provenanceView(result), [result]);

  // Reviews made here are kept until the result itself changes, so the component works
  // without the app storing them; onReview hands each one over for saving.
  const [reviewed, setReviewed] = useState(result);
  const reviewedRef = useRef(result);
  useEffect(() => {
    reviewedRef.current = result;
    setReviewed(result);
  }, [result]);
  const submitReview = useCallback(
    (review: Review) => {
      const next = addReview(reviewedRef.current, review);
      reviewedRef.current = next;
      setReviewed(next);
      onReview?.(review, next);
    },
    [onReview],
  );
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }),
    [locale],
  );
  const sourceMap = useMemo(() => new Map((sources ?? []).map((s) => [s.id, s])), [sources]);
  const baseId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState<{ id: string; pinned: boolean } | null>(
    initialOpen ? { id: initialOpen, pinned: true } : null,
  );

  const close = useCallback((returnFocusTo?: string) => {
    setOpen(null);
    if (returnFocusTo) {
      rootRef.current
        ?.querySelector<HTMLElement>(`[data-claim-id="${CSS.escape(returnFocusTo)}"]`)
        ?.focus();
    }
  }, []);

  // A pinned popover closes on a click or tap anywhere outside it.
  useEffect(() => {
    if (panel || !open?.pinned) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      const holder = rootRef.current?.querySelector(`[data-claim-holder="${CSS.escape(open.id)}"]`);
      if (holder && !holder.contains(target)) setOpen(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open, panel]);

  const toggle = (id: string) =>
    setOpen((current) =>
      !panel && current?.id === id && current.pinned ? null : { id, pinned: true },
    );

  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>, id: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggle(id);
    } else if (event.key === "Escape" && open?.id === id) {
      event.preventDefault();
      close(id);
    }
  };

  const renderClaim = (claim: Claim, text: string, key: number): ReactNode => {
    if (claim.label === "none") return <span key={key}>{text}</span>;
    const cardId = `${baseId}-card-${claim.id}`;
    const isOpen = open?.id === claim.id;
    const review = latestReview(reviewed, claim.id);
    const shown = displayLabel(claim, review);
    const [, head = text, lastWord = "", trailing = ""] = /^([\s\S]*?)(\S*)(\s*)$/.exec(text) ?? [];
    const reviewSr = review
      ? `, ${review.verdict === "confirmed" ? t.review.srConfirmed : review.verdict === "rejected" ? t.review.srRejected : t.review.srChanged}`
      : "";
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: hover is only a shortcut; the inner button and keyboard do the same.
      <span
        key={key}
        className="wf-claim"
        data-label={shown}
        data-review={review?.verdict}
        data-conflict={claim.conflict ? "true" : undefined}
        data-open={isOpen ? "true" : undefined}
        data-claim-holder={claim.id}
        onMouseEnter={() =>
          setOpen((current) =>
            current?.pinned && !panel ? current : { id: claim.id, pinned: panel },
          )
        }
        onMouseLeave={() => setOpen((current) => (current?.pinned || panel ? current : null))}
      >
        {/* biome-ignore lint/a11y/useSemanticElements: a <button> can't wrap inline sentence text without breaking line flow. */}
        <span
          role="button"
          tabIndex={0}
          className="wf-claim-text"
          data-claim-id={claim.id}
          aria-expanded={isOpen}
          aria-controls={isOpen ? cardId : undefined}
          onClick={() => toggle(claim.id)}
          onKeyDown={(event) => onKeyDown(event, claim.id)}
        >
          {head}
          {/* The last word and the marks share a no-wrap span, so a mark never starts a line. */}
          <span className="wf-tail">
            {lastWord}
            <span className="wf-marks">
              <Mark label={shown} className="wf-claim-mark" />
              {review ? <ReviewMark verdict={review.verdict} /> : null}
            </span>
          </span>
          {trailing}
          <span className="wf-sr">
            {" "}
            ({t.labels[shown]}
            {reviewSr})
          </span>
        </span>
        {isOpen && !panel ? (
          <ClaimCard
            id={cardId}
            claim={claim}
            t={t}
            sourceMap={sourceMap}
            onClose={() => close(claim.id)}
            review={review}
            reviewer={reviewer}
            onReview={submitReview}
            formatDate={(iso) => dateFormat.format(new Date(iso))}
          />
        ) : null}
      </span>
    );
  };

  // Counts follow the labels as shown, so an expert's corrections are reflected.
  const counts = useMemo(() => {
    const c: Record<Label, number> = { sourced: 0, interpreted: 0, reasoning: 0, none: 0 };
    for (const claim of view.claims) {
      c[claim.label === "none" ? "none" : reviewedLabel(claim, latestReview(reviewed, claim.id))]++;
    }
    return c;
  }, [view.claims, reviewed]);
  const checkedCount = useMemo(
    () =>
      view.claims.filter((claim) => {
        const review = latestReview(reviewed, claim.id);
        return claim.label !== "none" && review && review.verdict !== "rejected";
      }).length,
    [view.claims, reviewed],
  );
  const counted = SHOWN.reduce((sum, label) => sum + counts[label], 0);
  const rootClass = className ? `wf-root ${className}` : "wf-root";
  const openClaim = open
    ? view.claims.find((c) => c.id === open.id && c.label !== "none")
    : undefined;

  return (
    <div
      ref={rootRef}
      className={rootClass}
      lang={locale}
      data-wf-theme={theme === "auto" ? undefined : theme}
      data-card-mode={panel ? "panel" : undefined}
    >
      <div className="wf-answer">
        {view.runs.map((run, index) =>
          run.kind === "text" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional and never reorder.
            <span key={index}>{run.text}</span>
          ) : (
            renderClaim(run.claim, run.text, index)
          ),
        )}
      </div>
      {panel ? (
        <div className="wf-panel" aria-live="polite">
          {openClaim ? (
            <ClaimCard
              id={`${baseId}-card-${openClaim.id}`}
              claim={openClaim}
              t={t}
              sourceMap={sourceMap}
              onClose={() => close(openClaim.id)}
              review={latestReview(reviewed, openClaim.id)}
              reviewer={reviewer}
              onReview={submitReview}
              formatDate={(iso) => dateFormat.format(new Date(iso))}
            />
          ) : (
            <span className="wf-panel-hint">{t.panelHint}</span>
          )}
        </div>
      ) : null}
      {showLegend && counted > 0 ? (
        <div className="wf-legend">
          <span className="wf-bar" aria-hidden="true">
            {SHOWN.map((label) =>
              counts[label] > 0 ? (
                <span key={label} data-label={label} style={{ flexGrow: counts[label] }} />
              ) : null,
            )}
          </span>
          <span className="wf-legend-row">
            <span className="wf-legend-title">{t.legendTitle}</span>
            {SHOWN.map((label) => (
              <span key={label} className="wf-legend-item" data-label={label}>
                <Mark label={label} />
                <span className="wf-legend-count">{counts[label]}</span>
                <span className="wf-legend-label">{t.labels[label]}</span>
              </span>
            ))}
            {checkedCount > 0 ? (
              <span className="wf-legend-item wf-legend-checked">
                <ReviewMark verdict="confirmed" />
                <span className="wf-legend-count">{checkedCount}</span>
                <span className="wf-legend-label">{t.review.checked}</span>
              </span>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** The label a sentence is drawn with: an expert's correction, unless they set it to `none`. */
function displayLabel(claim: Claim, review: Review | undefined): Exclude<Label, "none"> {
  const label = reviewedLabel(claim, review);
  return (label === "none" ? claim.label : label) as Exclude<Label, "none">;
}

function ReviewMark({ verdict }: { verdict: Review["verdict"] }) {
  return (
    <svg
      className="wf-review-mark"
      data-verdict={verdict}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      focusable="false"
    >
      {verdict === "rejected" ? (
        <path
          d="M3.5 3.5l5 5M8.5 3.5l-5 5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M2.5 6.3l2.3 2.3 4.7-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function ClaimCard({
  id,
  claim,
  t,
  sourceMap,
  onClose,
  review,
  reviewer,
  onReview,
  formatDate,
}: {
  id: string;
  claim: Claim;
  t: Strings;
  sourceMap: Map<string, SourceInfo>;
  onClose: () => void;
  review?: Review;
  reviewer?: Review["reviewer"];
  onReview: (review: Review) => void;
  formatDate: (iso: string) => string;
}) {
  const shown = displayLabel(claim, review);
  return (
    // biome-ignore lint/a11y/useSemanticElements: the card sits inside running text, where a <fieldset> isn't allowed.
    <span
      id={id}
      className="wf-card"
      data-label={shown}
      role="group"
      aria-label={t.labels[shown]}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <span className="wf-card-head">
        <span className="wf-chip" data-label={shown}>
          {t.labels[shown]}
        </span>
        <span className="wf-card-desc">
          {claim.conflict ? t.conflictLabel : t.descriptions[shown]}
        </span>
        <button type="button" className="wf-close" aria-label={t.close} onClick={onClose}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
            <path
              d="M2 2l8 8M10 2l-8 8"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </span>
      {review ? (
        <ReviewStatus
          claim={claim}
          review={review}
          reviewer={reviewer}
          t={t}
          formatDate={formatDate}
        />
      ) : null}
      {claim.conflict ? <span className="wf-card-conflict">{t.conflict}</span> : null}
      {claim.evidence.map((evidence) => {
        const source = sourceMap.get(evidence.sourceId);
        const title = source?.title ?? evidence.sourceId;
        return (
          <span key={`${evidence.passageId}:${evidence.quote}`} className="wf-evidence">
            <q className="wf-quote">
              {evidence.context?.before}
              <mark className="wf-match">{evidence.quote}</mark>
              {evidence.context?.after}
            </q>
            <span className="wf-source">
              <svg
                className="wf-doc"
                width="14"
                height="14"
                viewBox="0 0 16 16"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M4 1.5h5.5L13 5v9.5H4z M9.5 1.5V5H13"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="wf-source-title">{title}</span>
              {source?.url ? (
                <a className="wf-open" href={source.url} target="_blank" rel="noreferrer noopener">
                  {t.openLink} ↗
                </a>
              ) : null}
            </span>
          </span>
        );
      })}
      {claim.evidence.length === 0 && claim.label === "reasoning" ? (
        <span className="wf-card-empty">{t.noEvidence}</span>
      ) : null}
      {claim.rationale ? (
        <span className="wf-rationale">
          {t.whyLabel}: {claim.rationale}
        </span>
      ) : null}
      {reviewer ? (
        <ReviewControls
          key={claim.id}
          claim={claim}
          own={review && review.reviewer.id === reviewer.id ? review : undefined}
          reviewer={reviewer}
          t={t}
          onReview={onReview}
        />
      ) : null}
    </span>
  );
}

function ReviewStatus({
  claim,
  review,
  reviewer,
  t,
  formatDate,
}: {
  claim: Claim;
  review: Review;
  reviewer?: Review["reviewer"];
  t: Strings;
  formatDate: (iso: string) => string;
}) {
  const name =
    reviewer && review.reviewer.id === reviewer.id
      ? t.review.you
      : (review.reviewer.name ?? review.reviewer.id);
  const values = { name, date: formatDate(review.at), label: t.labels[claim.label] };
  const text =
    review.verdict === "confirmed"
      ? fill(t.review.confirmedBy, values)
      : review.verdict === "rejected"
        ? fill(t.review.rejectedBy, values)
        : fill(t.review.changedBy, values);
  return (
    <span className="wf-review-status" data-verdict={review.verdict}>
      <ReviewMark verdict={review.verdict} />
      <span>
        {text}
        {review.note ? <span className="wf-review-note">{review.note}</span> : null}
      </span>
    </span>
  );
}

/**
 * Confirm and Reject save at once; Correct opens a short form for the right label and a note.
 * After a review, "Change review" opens the same form with the saved values.
 */
function ReviewControls({
  claim,
  own,
  reviewer,
  t,
  onReview,
}: {
  claim: Claim;
  own?: Review;
  reviewer: Review["reviewer"];
  t: Strings;
  onReview: (review: Review) => void;
}) {
  const formId = useId();
  const [editing, setEditing] = useState(false);
  const [verdict, setVerdict] = useState<Review["verdict"]>(own?.verdict ?? "corrected");
  const [label, setLabel] = useState<Label>(own?.label ?? otherLabel(claim.label));
  const [note, setNote] = useState(own?.note ?? "");

  const send = (v: Review["verdict"], extra: { label?: Label; note?: string } = {}) => {
    onReview({
      claimId: claim.id,
      verdict: v,
      ...(v === "corrected" ? { label: extra.label } : {}),
      ...(extra.note?.trim() ? { note: extra.note.trim() } : {}),
      reviewer,
      at: new Date().toISOString(),
    });
    setEditing(false);
  };

  if (!editing) {
    return (
      <span className="wf-review">
        {own ? null : <span className="wf-review-question">{t.review.question}</span>}
        <span className="wf-review-actions">
          {own ? (
            <button type="button" className="wf-review-button" onClick={() => setEditing(true)}>
              {t.review.edit}
            </button>
          ) : (
            <>
              <button type="button" className="wf-review-button" onClick={() => send("confirmed")}>
                <ReviewMark verdict="confirmed" />
                {t.review.confirm}
              </button>
              <button type="button" className="wf-review-button" onClick={() => send("rejected")}>
                <ReviewMark verdict="rejected" />
                {t.review.reject}
              </button>
              <button
                type="button"
                className="wf-review-button"
                onClick={() => {
                  setVerdict("corrected");
                  setEditing(true);
                }}
              >
                {t.review.correct}
              </button>
            </>
          )}
        </span>
      </span>
    );
  }

  const verdicts: [Review["verdict"], string][] = [
    ["confirmed", t.review.confirm],
    ["rejected", t.review.reject],
    ["corrected", t.review.correct],
  ];
  return (
    <span className="wf-review wf-review-form">
      <span className="wf-review-group" role="radiogroup" aria-label={t.review.verdict}>
        {verdicts.map(([value, text]) => (
          <label key={value} className="wf-review-option">
            <input
              type="radio"
              name={`${formId}-verdict`}
              checked={verdict === value}
              onChange={() => setVerdict(value)}
            />
            {text}
          </label>
        ))}
      </span>
      {verdict === "corrected" ? (
        <span className="wf-review-group" role="radiogroup" aria-label={t.review.rightLabel}>
          <span className="wf-review-legend" aria-hidden="true">
            {t.review.rightLabel}
          </span>
          {(["sourced", "interpreted", "reasoning", "none"] as Label[])
            .filter((l) => l !== claim.label)
            .map((l) => (
              <label key={l} className="wf-review-option">
                <input
                  type="radio"
                  name={`${formId}-label`}
                  checked={label === l}
                  onChange={() => setLabel(l)}
                />
                {t.labels[l]}
              </label>
            ))}
        </span>
      ) : null}
      <label className="wf-review-note-field">
        <span>{t.review.note}</span>
        <textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <span className="wf-review-actions">
        <button
          type="button"
          className="wf-review-button wf-review-save"
          onClick={() => send(verdict, { label, note })}
        >
          {t.review.save}
        </button>
        <button type="button" className="wf-review-button" onClick={() => setEditing(false)}>
          {t.review.cancel}
        </button>
      </span>
    </span>
  );
}

/** A sensible first choice when correcting: the label one step weaker. */
function otherLabel(label: Label): Label {
  return label === "sourced" ? "interpreted" : label === "interpreted" ? "reasoning" : "sourced";
}
