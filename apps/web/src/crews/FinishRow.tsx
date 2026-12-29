// One of the last rows of a finished room's log: something to say, and what can be done about it. Set as the
// log sets its rows (crews.css, `.crew-finish`).
import { useId } from "react";
import { Button } from "@/components/ui/button";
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

/** One way on from here: the first is the main one, where one is. */
export function Way({
  main = false,
  ...button
}: React.ComponentProps<"button"> & { main?: boolean }) {
  return (
    <Button variant={main ? "inverse" : "secondary"} size="lg" {...button} />
  );
}
