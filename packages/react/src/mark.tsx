import type { Label } from "@wherefromtech/core";

/**
 * The Triad marks: a solid dot for sourced, a diamond for interpreted, an open ring for AI
 * reasoning. Distinct shapes, so a label never depends on colour alone.
 */
export function Mark({
  label,
  size = 10,
  className,
}: {
  label: Label;
  size?: number;
  className?: string;
}) {
  if (label === "none") return null;
  return (
    <svg
      className={className ? `wf-mark ${className}` : "wf-mark"}
      data-label={label}
      width={size}
      height={size}
      viewBox="0 0 10 10"
      aria-hidden="true"
      focusable="false"
    >
      {label === "sourced" ? <circle cx="5" cy="5" r="4.2" fill="currentColor" /> : null}
      {label === "interpreted" ? (
        <rect x="2" y="2" width="6" height="6" transform="rotate(45 5 5)" fill="currentColor" />
      ) : null}
      {label === "reasoning" ? (
        <circle cx="5" cy="5" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      ) : null}
    </svg>
  );
}
