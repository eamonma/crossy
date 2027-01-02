// The other clues tried for an answer, in the maker's order, and the one that is in the field among them.
import { Copy } from "@crossy/copy/studio";
import { ArrowUpIcon, Cross2Icon } from "@radix-ui/react-icons";
import { Button } from "@/components/ui/button";
import { ListRow, ListRowText } from "@/components/ui/list-row";
import { hasText, isFinal, plainText } from "@crossy/clues";
import type { AnswerRecord } from "@crossy/clues";
import { SectionHead } from "../parts/Head";
import { ClueLine, StateMark } from "./marks";
import { useClueDesk } from "./useClueDesk";

const text = Copy.studioClues;

export function Drafts({
  record,
  onUse,
}: {
  record: AnswerRecord | undefined;
  onUse: () => void;
}) {
  const { clue, numbers, act, editable, startingDraft } = useClueDesk();
  const all = record?.clues ?? [];
  if (all.length + (startingDraft ? 1 : 0) < 2) return null;
  return (
    <section>
      <SectionHead count={all.length + (startingDraft ? 1 : 0)}>
        {text.drafts.title}
      </SectionHead>
      <ul className="m-0 mt-1 flex list-none flex-col p-0">
        {all.map((draft, i) => {
          const here = draft.id === clue?.id;
          const words = plainText(draft.parts, numbers) || text.drafts.empty;
          return (
            <li key={draft.id} className="flex items-center gap-1">
              <ListRow
                aria-current={here || undefined}
                onClick={() => {
                  act.useDraft(draft.id);
                  onUse();
                }}
                className="mr-0 w-auto flex-1"
              >
                <StateMark
                  state={
                    !draft.accepted
                      ? "suggested"
                      : isFinal(record, draft)
                        ? "final"
                        : "draft"
                  }
                />
                <ListRowText className="wrap-anywhere">
                  {hasText(draft) ? (
                    <ClueLine clue={draft} numbers={numbers} />
                  ) : (
                    text.drafts.empty
                  )}
                </ListRowText>
              </ListRow>
              {i > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={text.drafts.moveUp({ clue: words })}
                  disabled={!editable}
                  onClick={() => act.moveDraft(draft.id, -1)}
                >
                  <ArrowUpIcon />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={text.drafts.delete({ clue: words })}
                disabled={!editable}
                onClick={() => act.removeDraft(draft.id)}
              >
                <Cross2Icon />
              </Button>
            </li>
          );
        })}
        {startingDraft && (
          <li>
            <ListRow asChild aria-current>
              <div>
                <StateMark state="noClue" spoken={false} />
                <ListRowText>
                  <span className="text-text-muted">{text.drafts.empty}</span>
                </ListRowText>
              </div>
            </ListRow>
          </li>
        )}
      </ul>
    </section>
  );
}
