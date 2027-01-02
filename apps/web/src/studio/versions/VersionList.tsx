// A puzzle's versions, opened from the saved line: keep what is here now under a name, or choose an
// older one. A chosen version stands in the grid, read only, and this says what differs and offers
// the one way to go back to it.
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";
import { Cross1Icon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Copy as Shared } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStudio } from "../contracts";
import type {
  ChosenVersion,
  PanelProps,
  PuzzleOnline,
  SavedListProps,
  StudioStore,
  Version,
  VersionStop,
  Versions,
  VersionsState,
} from "../contracts";
import { SignInButton } from "../SignInButton";
import { useKeptFocus } from "../useKeptFocus";
import { byDay, timeOf } from "./byDay";
import { differences } from "./differences";
import { VersionMenu } from "./VersionMenu";
import "./versions.css";

const words = Copy.studioVersions;

export function VersionList({
  studio,
  services,
  form,
  onClose,
}: SavedListProps) {
  const { online } = services;
  return online === undefined ? null : (
    <List studio={studio} online={online} form={form} onClose={onClose} />
  );
}

function List({
  studio,
  online,
  form,
  onClose,
}: {
  studio: StudioStore;
  online: PuzzleOnline;
  form: PanelProps["form"];
  onClose: () => void;
}) {
  const { versions } = online;
  const kept = useKeptFocus<HTMLElement>();
  const state = useSyncExternalStore(versions.subscribe, versions.read);
  useEffect(() => {
    void versions.refresh();
    // The puzzle comes back to the grid when the list goes.
    return () => void versions.choose(null);
  }, [versions]);
  const id = useId();
  const { chosen, busy } = state;
  const days = useMemo(
    () => byDay(state.versions ?? [], online.now()),
    [state.versions, online],
  );
  return (
    <section
      {...kept}
      className="sv-list outline-none"
      data-form={form}
      aria-labelledby={id}
    >
      <header className="sv-top">
        <h2 id={id} className="sv-title">
          {words.title}
        </h2>
        <Button
          variant="ghost"
          size="icon"
          aria-label={words.close}
          onClick={onClose}
        >
          <Cross1Icon />
        </Button>
      </header>
      <div className="sv-scroll">
        <Naming versions={versions} state={state} />
        {state.stop !== null && <Stopped stop={state.stop} online={online} />}
        {state.trouble !== null && state.stop === null && (
          <Stopped
            stop={state.trouble === "offline" ? "offline" : "signIn"}
            online={online}
            quiet
          />
        )}
        <ul className="sv-rows">
          <li>
            <Row
              on={chosen === null}
              disabled={busy === "using"}
              onChoose={() => void versions.choose(null)}
              first={words.now}
            />
          </li>
        </ul>
        {state.versions === null ? (
          state.trouble === null && (
            <div role="status" aria-label={words.loading} />
          )
        ) : state.versions.length === 0 && state.stop === null ? (
          <p className="sv-line sv-quiet">{words.none}</p>
        ) : (
          days.map((day) => (
            <section key={day.name}>
              <h3 className="sv-day">{day.name}</h3>
              <ul className="sv-rows sv-kept">
                {day.versions.map((version) => (
                  <VersionRow
                    key={version.id}
                    version={version}
                    chosen={chosen?.version.id === version.id ? chosen : null}
                    busy={busy}
                    versions={versions}
                    studio={studio}
                  />
                ))}
              </ul>
            </section>
          ))
        )}
        {state.older && (
          <Button variant="quietLink" onClick={() => void versions.more()}>
            {words.older}
          </Button>
        )}
      </div>
    </section>
  );
}

function Naming({
  versions,
  state,
}: {
  versions: Versions;
  state: VersionsState;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const { named, busy, chosen } = state;
  // What it names is the puzzle, which is not what is on screen now.
  if (chosen !== null) return null;
  return (
    <form
      className="sv-naming"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() === "") return;
        void versions.name(name).then(() => {
          if (versions.read().named !== null) setName("");
        });
      }}
    >
      <Label htmlFor={id}>{words.nameLabel}</Label>
      <div className="sv-name">
        <Input
          id={id}
          autoComplete="off"
          maxLength={200}
          placeholder={words.namePlaceholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button
          type="submit"
          variant="secondary"
          size="lg"
          disabled={name.trim() === "" || busy !== null}
        >
          {words.nameAction}
        </Button>
      </div>
      {/* The list shows it, to whoever sees the list. */}
      <p role="status" className="sr-only">
        {named !== null && words.named({ name: named.name ?? "" })}
      </p>
    </form>
  );
}

function Row({
  on,
  disabled,
  onChoose,
  first,
  children,
}: {
  on: boolean;
  disabled: boolean;
  onChoose: () => void;
  first: ReactNode;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className="sv-row"
      aria-current={on || undefined}
      disabled={disabled}
      onClick={onChoose}
    >
      <span className="sv-first">{first}</span>
      {children}
    </button>
  );
}

function VersionRow({
  version,
  chosen,
  busy,
  versions,
  studio,
}: {
  version: Version;
  chosen: ChosenVersion | null;
  busy: VersionsState["busy"];
  versions: Versions;
  studio: StudioStore;
}) {
  const time = <time className="sv-time">{timeOf(version.keptAt)}</time>;
  return (
    <li>
      <Row
        on={chosen !== null}
        disabled={busy === "using" && chosen === null}
        onChoose={() => void versions.choose(version)}
        first={
          <>
            <span className="sv-name-text">
              {version.name ?? words.why[version.kind]}
            </span>
            {time}
          </>
        }
      >
        {version.name !== null && version.kind !== "named" && (
          <span className="sv-why">{words.why[version.kind]}</span>
        )}
        <span className="sv-why">
          {words.progress({
            filled: version.filled,
            squares: version.squares,
            clued: version.clued,
            entries: version.entries,
          })}
        </span>
      </Row>
      {version.kind === "named" && (
        <VersionMenu
          version={version}
          versions={versions}
          disabled={busy !== null}
        />
      )}
      {chosen !== null && (
        <Chosen
          chosen={chosen}
          busy={busy === "using"}
          versions={versions}
          studio={studio}
        />
      )}
    </li>
  );
}

/** What differs, and the way to have it back. */
function Chosen({
  chosen: { document, unreadable },
  busy,
  versions,
  studio,
}: {
  chosen: ChosenVersion;
  busy: boolean;
  versions: Versions;
  studio: StudioStore;
}) {
  const puzzle = useStudio(studio, (s) => s.document);
  const found = useMemo(
    () => (document === null ? null : differences(document, puzzle)),
    [document, puzzle],
  );
  // The line after a clash chooses one that may be far down the list.
  const at = useRef<HTMLDivElement>(null);
  const ready = found !== null;
  useEffect(() => {
    if (ready) at.current?.scrollIntoView?.({ block: "nearest" });
  }, [ready]);
  if (unreadable)
    return <p className="sv-line sv-chosen">{words.unreadable}</p>;
  if (found === null)
    return (
      <p role="status" className="sv-line sv-quiet sv-chosen">
        {words.opening}
      </p>
    );
  const { squares, clues, title, byline, size, look } = found;
  const same =
    squares.size === 0 &&
    clues.length === 0 &&
    title === null &&
    byline === null &&
    !look &&
    !size;
  return (
    <div ref={at} className="sv-chosen">
      {same && <p className="sv-line">{words.same}</p>}
      {size && <p className="sv-line">{words.size}</p>}
      {look && <p className="sv-line">{words.look}</p>}
      {squares.size > 0 && (
        <p className="sv-line">{words.squares({ count: squares.size })}</p>
      )}
      {clues.length > 0 && (
        <div>
          <p className="sv-line">{words.clues({ count: clues.length })}</p>
          <dl className="sv-clues">
            {clues.map((clue) => (
              <Change
                key={`${clue.place.dir} ${clue.number}`}
                name={Shared.solve.clueName({
                  number: clue.number,
                  direction: clue.place.dir,
                })}
                then={clue.then ?? words.noClue}
                now={clue.now ?? words.noClue}
              />
            ))}
          </dl>
        </div>
      )}
      {(title !== null || byline !== null) && (
        <dl className="sv-clues">
          {title !== null && (
            <Change
              name={words.titleChanged}
              then={title.then || words.blank}
              now={title.now || words.blank}
            />
          )}
          {byline !== null && (
            <Change
              name={words.bylineChanged}
              then={byline.then || words.blank}
              now={byline.now || words.blank}
            />
          )}
        </dl>
      )}
      {!same && (
        <div className="sv-use">
          {busy ? (
            <p role="status" className="sv-line">
              {words.using}
            </p>
          ) : (
            <>
              <Button size="lg" onClick={() => void versions.use()}>
                {words.use}
              </Button>
              <p className="sv-line sv-quiet">{words.useHint}</p>
            </>
          )}
        </div>
      )}
      {!busy && (
        <Button variant="quietLink" onClick={() => void versions.choose(null)}>
          {words.back}
        </Button>
      )}
    </div>
  );
}

function Change({
  name,
  then,
  now,
}: {
  name: string;
  then: string;
  now: string;
}) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{words.then({ text: then })}</dd>
      <dd className="sv-quiet">{words.nowIs({ text: now })}</dd>
    </div>
  );
}

function Stopped({
  stop,
  online,
  quiet = false,
}: {
  stop: VersionStop;
  online: PuzzleOnline;
  quiet?: boolean;
}) {
  const { stopped } = words;
  const line = (): string => {
    switch (stop) {
      case "offline":
        return stopped.offline;
      case "signIn":
        return stopped.signIn;
      case "noAccount":
        return stopped.noAccount;
      case "movedOn":
        return stopped.movedOn;
      case "clash":
        return stopped.clash;
      case "tooMany":
        return stopped.tooMany;
      case "none":
        return stopped.none;
      case "deleted":
        return Copy.studio.account.deleted;
      case "newer":
        return Copy.studio.account.newer;
      case "here":
      case "gone":
      case "refused":
        return stopped.notSaved;
    }
  };
  return (
    <div
      role="alert"
      className="sv-line sv-stopped"
      data-quiet={quiet || undefined}
    >
      {line()}
      {stop === "signIn" && <SignInButton online={online} size="lg" />}
    </div>
  );
}
