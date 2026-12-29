// One of the last rows of a finished room's log: something to say, and what can be done about it. Set as the
// log sets its rows (crews.css, `.crew-finish`).
import { useId } from "react";
import { ChevronRightIcon } from "@radix-ui/react-icons";
import { ErrorLine } from "../ui/ErrorLine";

export function Offer({
  title,
  body,
  picture,
  refused = null,
  children,
}: {
  title: string;
  /** Empty when the title says all there is. */
  body: string;
  /** What stands where a row of the log has its time. */
  picture: React.ReactNode;
  refused?: string | null;
  children: React.ReactNode;
}) {
  const heading = useId();
  return (
    <section className="crew-finish" aria-labelledby={heading}>
      <div className="crew-ticket">
        {picture}
        <div className="min-w-0">
          <h2 id={heading} className="crew-ticket-title">
            {title}
          </h2>
          {/* Always there, so what lands in it is announced. */}
          <p className="crew-ticket-line" role="status">
            {body}
          </p>
          {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
        </div>
        <div className="crew-ticket-buttons">{children}</div>
      </div>
    </section>
  );
}

/** One way on from here, as plain as the log's own words. Alone, it has the whole row to press. */
export function Way({
  quiet = false,
  does = false,
  back = false,
  children,
  ...button
}: React.ComponentProps<"button"> & {
  quiet?: boolean;
  /** It changes something and leads nowhere, so a press beside it is not one on it. */
  does?: boolean;
  /** It undoes what was just done, and points nowhere. */
  back?: boolean;
}) {
  return (
    <button
      type="button"
      className="crew-way"
      data-quiet={quiet || undefined}
      data-does={does || undefined}
      {...button}
    >
      {children}
      {!quiet && !back && <ChevronRightIcon aria-hidden />}
    </button>
  );
}
