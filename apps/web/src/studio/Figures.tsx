// A sentence whose numbers change in place. Tabular figures keep a number one width as it counts;
// the type gives them to full stops and spaces as well, which then stand apart from their words. So
// they are set on the digits, and never on the sentence.
import type { ReactNode } from "react";

export const Figures = ({ children }: { children: string }): ReactNode =>
  children.split(/(\d+)/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="tabular-nums">
        {part}
      </span>
    ) : (
      part
    ),
  );
