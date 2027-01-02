// The one head a panel has, and the one head a section in a panel has.
import type { ReactNode, Ref } from "react";
import { cx } from "../../ui/primitives";
import { Figures } from "../Figures";

const NAME =
  "m-0 flex min-w-0 items-baseline gap-2 font-sans text-body font-semibold text-text";

export function PanelHead({
  children,
  letters,
  fact,
  mark,
  action,
  id,
  ref,
}: {
  /** The panel's name, or the entry's. */
  children: ReactNode;
  /** An entry's letters, where it is an entry. */
  letters?: string | undefined;
  /** One thing to know, at the end. */
  fact?: string | undefined;
  mark?: ReactNode;
  /** One button at the end, such as Close. */
  action?: ReactNode;
  id?: string;
  /** To give the head the keyboard once a list under it has gone. */
  ref?: Ref<HTMLHeadingElement>;
}) {
  const name = (
    <>
      {children}
      {letters !== undefined && (
        <span
          className="min-w-0 truncate font-mono text-ui font-medium tracking-caps"
          title={letters}
        >
          {letters}
        </span>
      )}
    </>
  );
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      {mark !== undefined && <span className="self-center">{mark}</span>}
      {ref === undefined ? (
        <h2 id={id} className={NAME}>
          {name}
        </h2>
      ) : (
        <h2 ref={ref} id={id} tabIndex={-1} className={`${NAME} outline-none`}>
          {name}
        </h2>
      )}
      {fact !== undefined && (
        <span className="ml-auto flex-none text-ui text-text-muted">
          <Figures>{fact}</Figures>
        </span>
      )}
      {action !== undefined && <span className="ml-auto">{action}</span>}
    </div>
  );
}

export function SectionHead({
  children,
  count,
  quiet = false,
  id,
}: {
  children: ReactNode;
  count?: number;
  id?: string;
  /** What can wait. */
  quiet?: boolean;
}) {
  return (
    <h3
      id={id}
      className={cx(
        "m-0 flex items-baseline gap-1.5 font-sans text-ui",
        quiet ? "font-medium text-text-muted" : "font-semibold text-text",
      )}
    >
      {children}
      {count !== undefined && (
        <span className="font-normal text-text-muted">
          <Figures>{count.toLocaleString("en-US")}</Figures>
        </span>
      )}
    </h3>
  );
}
