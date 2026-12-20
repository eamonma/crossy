// The settings page grammar, shared by every section: a section is a sans heading plus
// rows; a row is a label with its explanation on the left and the control right-aligned; the
// dashed rule (primitives.Divider) separates rows. No nested cards, no red danger box. Heights are
// rem literals where they matter (the Radix spacing tokens remap Tailwind's numeric scale).
import type { ReactNode } from "react";
import { cx } from "../primitives";

/** A section of the one column: an anchored sans heading, an optional intro, its rows,
 *  and an optional footer that states the section's scope. */
export function Section({
  id,
  title,
  intro,
  footer,
  children,
}: {
  id: string;
  title: string;
  intro?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <h2
        id={`${id}-title`}
        className="m-0 font-sans text-lead font-semibold text-text"
      >
        {title}
      </h2>
      {intro !== undefined && (
        <div className="mt-1 text-ui text-text-muted">{intro}</div>
      )}
      <div className="mt-2 flex flex-col">{children}</div>
      {footer !== undefined && <Footnote>{footer}</Footnote>}
    </section>
  );
}

/** The quiet line under a section or row group: scope, consequence, who sees what. */
export function Footnote({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cx("mt-2 mb-0 text-caption text-text-subtle", className)}>
      {children}
    </p>
  );
}

/** The one row grammar: label and explanation left, control right. On a phone a wide control
 *  wraps beneath the label rather than crushing it; ml-auto keeps it right-aligned either way. */
export function SettingRow({
  label,
  labelId,
  description,
  control,
  error,
}: {
  label: ReactNode;
  labelId?: string;
  description?: ReactNode;
  control?: ReactNode;
  error?: string | null;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 py-4">
        <div className="min-w-[12rem] flex-1">
          <div id={labelId} className="text-body font-medium text-text">
            {label}
          </div>
          {description !== undefined && (
            <div className="mt-0.5 text-ui text-text-muted">{description}</div>
          )}
        </div>
        {control !== undefined && (
          <div className="ml-auto max-w-full shrink-0">{control}</div>
        )}
      </div>
      <InlineError message={error ?? null} className="-mt-2 pb-3" />
    </div>
  );
}

/** An inline failure line: never silent, announced once, retryable from where it sits. */
export function InlineError({
  message,
  className,
}: {
  message: string | null;
  className?: string;
}) {
  if (message === null) return null;
  return (
    <p
      className={cx("m-0 text-caption text-danger-text", className)}
      role="alert"
    >
      {message}
    </p>
  );
}

/** A connected segmented control: one sand track, the chosen segment raised on the panel face.
 *  role="radiogroup"/"radio" carries the state; arrow keys move between options. */
export function Segmented<T extends string>({
  ariaLabel,
  ariaLabelledBy,
  value,
  options,
  onChange,
  wrap = false,
}: {
  ariaLabel?: string;
  ariaLabelledBy?: string;
  value: T;
  options: readonly { value: T; label: string; title?: string }[];
  onChange: (next: T) => void;
  /** Lay the options on more lines when they outrun the row: a long list on a phone. */
  wrap?: boolean;
}) {
  const index = options.findIndex((o) => o.value === value);
  function move(delta: number, from: HTMLElement): void {
    const n = options.length;
    const next = options[(((index + delta) % n) + n) % n];
    if (next === undefined) return;
    onChange(next.value);
    const group = from.parentElement;
    const target = group?.querySelector<HTMLElement>(
      `[data-value="${next.value}"]`,
    );
    target?.focus();
  }
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={cx(
        "inline-flex items-center gap-0.5 rounded-4 bg-sand-4 p-0.5",
        wrap && "flex-wrap justify-end",
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            title={option.title}
            data-value={option.value}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(1, e.currentTarget);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(-1, e.currentTarget);
              }
            }}
            className={cx(
              "rounded-3 px-3 text-ui whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 ease-[var(--ease-out)]",
              "outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
              selected
                ? "bg-panel font-medium text-text shadow-sm"
                : "text-text-muted hover:text-text",
            )}
            style={{ height: "1.875rem" }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Progress on an unchanged label (design/settings/UX.md): a small ring that inherits the ink. */
export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className={cx("size-3.5 animate-spin", className)}
    >
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="2"
      />
      <path
        d="M14 8a6 6 0 0 0-6-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
