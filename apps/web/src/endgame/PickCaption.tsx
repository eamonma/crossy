// A pick's sentence, with each person's name carrying their colour dot (ENDGAME.md section
// 6.1). The words arrive already chosen and formatted (sentences.ts); this only draws them.
// The dot never parts from the name it marks: it is bound to the name's first word, so a long
// name can still wrap after it.
import type { People } from "./people";
import type { RenderedPick } from "./sentences";

export function PickCaption({
  pick,
  people,
  as: Tag = "p",
}: {
  pick: RenderedPick;
  people: People;
  /** A span where a paragraph may not stand. */
  as?: "p" | "span";
}) {
  return (
    <Tag className="eg-caption">
      {pick.parts.map((part, i) => {
        if ("text" in part) return part.text;
        const space = part.name.indexOf(" ");
        const lead = space < 0 ? part.name : part.name.slice(0, space);
        return (
          <span key={i} className="eg-name">
            <span className="eg-name-lead">
              <span
                className="eg-dot"
                aria-hidden
                style={{ background: people.colorOf(part.user) }}
              />
              {lead}
            </span>
            {space < 0 ? "" : part.name.slice(space)}
          </span>
        );
      })}
    </Tag>
  );
}
