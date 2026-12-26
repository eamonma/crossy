// Reactions (design/settings/UX.md, "Reactions" and "Web: one column"): the five as the tray
// strip, `!` and `?` keycaps on the first two. Click one to open a popover anchored to it: the
// Suggested grid, a free-entry field ("Use" commits), and Reset to defaults when the set differs
// from the defaults. One commit model: every pick saves at once through PATCH /me (no Edit, no
// Save/Cancel). Picking an emoji already in the set swaps the two. The strip shows the pick
// immediately while the write is in flight; a failure reverts it and says why, inline under the
// strip, keyed on the code. Guests work the same way (their /me holds the set like any account's).
import { useState } from "react";
import type {
  Identity,
  IdentitySession,
  SetReactionSetReason,
} from "../../identity";
import {
  DEFAULT_REACTION_SET,
  HOUSE_PICKS,
  REACTION_SLOTS,
} from "../../reactions/reactionSet";
import { isReactionEmoji } from "../../reactions/reactionEmoji";
import { Keycap } from "../../reactions/Keycap";
import { cx } from "../primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Copy } from "@crossy/copy/web";
import { reactionAriaLabel, reactionSetErrorOf } from "./copy";
import { InlineError, Section, Spinner } from "./layout";
import {
  effectiveReactionSet,
  newestGrapheme,
  replaceReaction,
} from "./reactionEdit";

const COPY = Copy.settings.reactions;

export function ReactionsSection({
  identity,
  session,
}: {
  identity: Identity;
  session: IdentitySession;
}) {
  const saved = effectiveReactionSet(session.reactionSet);
  // The set being written, shown on the strip until the write lands or fails.
  const [pending, setPending] = useState<readonly string[] | null>(null);
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState<SetReactionSetReason | null>(null);

  const shown = pending ?? saved;
  const saving = pending !== null;
  const differsFromDefaults = saved.some(
    (e, i) => e !== DEFAULT_REACTION_SET[i],
  );

  async function write(
    next: readonly string[] | null,
    index: number | null,
  ): Promise<void> {
    setOpen(null);
    setError(null);
    setPending(next ?? DEFAULT_REACTION_SET);
    setPendingIndex(index);
    // Reset is null on the wire (PROTOCOL.md §12), never the five defaults spelled out.
    const result = await identity.setReactionSet(
      next === null ? null : [...next],
    );
    // On success the adapter adopted the canonical set and fired onChange, so `saved` is current.
    setPending(null);
    setPendingIndex(null);
    if (!result.ok) setError(result.reason);
  }

  function pick(index: number, emoji: string): void {
    const next = replaceReaction(shown, index, emoji);
    if (next === null) {
      setOpen(null);
      return;
    }
    void write(next, index);
  }

  return (
    <Section
      id="reactions"
      title={COPY.title}
      intro={
        <>
          <p className="m-0">{COPY.intro}</p>
          <p className="m-0 pointer-coarse:hidden">{COPY.howToSend}</p>
          <p className="m-0 hidden pointer-coarse:block">
            {COPY.howToSendTouch}
          </p>
        </>
      }
      footer={session.isAnonymous ? COPY.guestFooter : COPY.footer}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 pb-1">
        <ul
          className="m-0 flex list-none items-center gap-1.5 p-0"
          aria-label={COPY.title}
        >
          {REACTION_SLOTS.map((meta, i) => {
            const emoji = shown[i] ?? "";
            return (
              <li key={meta.leaderKey}>
                <Popover
                  open={open === i}
                  onOpenChange={(next) => setOpen(next ? i : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      disabled={saving}
                      aria-label={reactionAriaLabel(i, emoji)}
                      className={cx(
                        "relative flex items-center justify-center rounded-4 border bg-panel leading-none",
                        "transition-[transform,border-color,box-shadow] duration-150 ease-[var(--ease-out)]",
                        "hover:-translate-y-px hover:shadow-sm",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                        "disabled:pointer-events-none",
                        open === i
                          ? "-translate-y-px border-gold-9 shadow-sm"
                          : "border-border",
                      )}
                      style={{
                        width: "2.75rem",
                        height: "2.75rem",
                        fontSize: "1.45rem",
                      }}
                    >
                      <span
                        aria-hidden
                        className={cx(
                          "transition-opacity",
                          saving && pendingIndex !== i && "opacity-60",
                        )}
                      >
                        {emoji}
                      </span>
                      {saving && pendingIndex === i && (
                        <span className="absolute -top-1 -right-1 rounded-full bg-panel text-text-muted">
                          <Spinner className="size-3" />
                        </span>
                      )}
                      {meta.directKey !== undefined && (
                        <span className="pointer-events-none absolute -right-1 -bottom-1">
                          <Keycap>{meta.directKey}</Keycap>
                        </span>
                      )}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    sideOffset={8}
                    className="w-[17.5rem] gap-3 p-3"
                  >
                    <ReactionPicker
                      current={emoji}
                      onPick={(e) => pick(i, e)}
                      onReset={
                        differsFromDefaults
                          ? () => void write(null, null)
                          : undefined
                      }
                    />
                  </PopoverContent>
                </Popover>
              </li>
            );
          })}
        </ul>
        <span className="text-ui text-text-subtle">{COPY.editInstruction}</span>
      </div>
      <InlineError
        message={error === null ? null : reactionSetErrorOf(error)}
        className="pt-2"
      />
    </Section>
  );
}

/** The popover body: what replaces `current`. Every pick commits through onPick. */
export function ReactionPicker({
  current,
  onPick,
  onReset,
}: {
  current: string;
  onPick: (emoji: string) => void;
  onReset: (() => void) | undefined;
}) {
  const [entry, setEntry] = useState("");
  const [entryError, setEntryError] = useState(false);

  function commitEntry(): void {
    const value = entry.trim();
    if (value === "") return;
    // The API's per-emoji rule exactly (one RGI emoji grapheme within 32 UTF-8 bytes).
    if (!isReactionEmoji(value)) {
      setEntryError(true);
      return;
    }
    onPick(value);
  }

  return (
    <>
      <div className="text-body font-medium text-text">
        {COPY.replaceHeading({ emoji: current })}
      </div>

      <div>
        <div className="mb-1.5 text-caption font-medium text-text-subtle">
          {COPY.suggested}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {HOUSE_PICKS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={COPY.pick({ emoji })}
              aria-current={emoji === current ? "true" : undefined}
              onClick={() => onPick(emoji)}
              className={cx(
                "flex items-center justify-center rounded-3 leading-none",
                "transition-[transform,background-color] duration-100 ease-[var(--ease-out)]",
                "hover:bg-sand-3 active:scale-90",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                emoji === current && "bg-gold-3",
              )}
              style={{ height: "2.25rem", fontSize: "1.25rem" }}
            >
              <span aria-hidden>{emoji}</span>
            </button>
          ))}
        </div>
      </div>

      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          commitEntry();
        }}
      >
        <Input
          value={entry}
          aria-label={COPY.entryLabel}
          aria-invalid={entryError}
          placeholder={COPY.entryPrompt}
          className="flex-1"
          style={{ height: "2rem" }}
          onChange={(e) => {
            setEntry(newestGrapheme(e.target.value));
            setEntryError(false);
          }}
        />
        <Button
          type="submit"
          variant="secondary"
          size="lg"
          disabled={entry.trim() === ""}
          style={{ height: "2rem" }}
        >
          {COPY.use}
        </Button>
      </form>
      {entryError && (
        <p className="-mt-1.5 mb-0 text-caption text-danger-text" role="alert">
          {COPY.rule}
        </p>
      )}

      {onReset !== undefined && (
        <div className="border-t border-dashed border-border-dashed pt-2">
          <Button
            variant="ghost"
            size="lg"
            className="-mx-1.5 text-text-muted"
            onClick={onReset}
          >
            {COPY.reset}
          </Button>
        </div>
      )}
    </>
  );
}
