// A crew's name, in place of the page's heading while it is being written. An empty name takes it off,
// and the crew is called by its people again.
import { useId, useState } from "react";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canonicalizeDisplayName, sanitizeDisplayName } from "../profile/name";
import { ErrorLine } from "../ui/ErrorLine";

const C = Copy.crews.settings;

export function CrewNameForm({
  name,
  unnamed,
  save,
  onDone,
}: {
  name: string | null;
  /** What the crew is called without a name, which is what an empty field saves. */
  unnamed: string;
  /** Resolves to why not as a sentence, or null once it is saved. */
  save: (name: string | null) => Promise<string | null>;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(name ?? "");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const hint = useId();
  async function submit(): Promise<void> {
    const next = canonicalizeDisplayName(draft);
    if (next === (name ?? "")) return onDone();
    setBusy(true);
    setRefused(null);
    const why = await save(next === "" ? null : next);
    setBusy(false);
    if (why === null) onDone();
    else setRefused(why);
  }
  return (
    <form
      className="mb-3 flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onDone();
      }}
    >
      <Input
        variant="displayName"
        value={draft}
        autoFocus
        autoComplete="off"
        placeholder={unnamed}
        aria-label={C.nameLabel}
        aria-describedby={hint}
        aria-invalid={refused !== null || undefined}
        onChange={(event) => {
          setDraft(sanitizeDisplayName(event.target.value));
          setRefused(null);
        }}
      />
      <p id={hint} className="m-0 text-caption text-text-muted">
        {C.nameHint}
      </p>
      {refused !== null && <ErrorLine role="alert">{refused}</ErrorLine>}
      <div className="flex gap-2">
        <Button type="submit" variant="inverse" size="lg" disabled={busy}>
          {C.nameSave}
        </Button>
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          {C.cancel}
        </Button>
      </div>
    </form>
  );
}
