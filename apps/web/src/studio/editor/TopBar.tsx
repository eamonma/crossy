// The bar over an open puzzle. While a layout is being edited it says so instead, with the ways to
// finish: Reset layout, Save as new layout and Done.
import { useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  DotsHorizontalIcon,
  ResetIcon,
  UpdateIcon,
} from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedOption, SegmentedTrack } from "@/components/ui/segmented";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cx } from "../../ui/primitives";
import { isMacPlatform } from "../../shortcuts/chords";
import { keyHint } from "../actions/rows";
import { useStudio } from "../contracts";
import type {
  PuzzleOnline,
  SaveState,
  StudioStore,
  SyncNotice,
} from "../contracts";
import { Figures } from "../Figures";
import type { DeskState, LayoutStore } from "../layout/layoutStore";
import {
  LOOK_KEY,
  MORE_LAYOUTS,
  PRESETS,
  STEPS,
  keyOfStep,
} from "../layout/presets";
import { findingsOf, stepsLeft } from "@crossy/studio-desk";
import type { StepsLeft } from "@crossy/studio-desk";
import { PublishButton } from "../publishing/PublishButton";
import { ToolSwitch } from "./ToolSwitch";

const words = Copy.studio.editor;
/** A tip is for a pointer that can rest on something. On a phone it would sit over the grid. */
const canHover = (): boolean => !window.matchMedia("(hover: none)").matches;

export interface TopBarProps {
  studio: StudioStore;
  account: SyncNotice | null;
  /** What was published of it. Absent where nothing can be. */
  online: PuzzleOnline | undefined;
  /** The row of commands under the bar is showing, and has the switch for what a click does. */
  toolbar: boolean;
  layouts: LayoutStore;
  layout: DeskState;
  form: "desktop" | "phone";
  title: RefObject<HTMLInputElement | null>;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onBack: () => void;
  onLayouts: () => void;
  /** The saved line opens and closes a list. Null: there is none. */
  savedList: { readonly open: boolean; readonly toggle: () => void } | null;
  onCommands: (from: HTMLElement) => void;
  onPublish: () => void;
  /** Review is open and publishes from its own foot, so the filled button is there. */
  publishInReview: boolean;
  /** The Look step, for whoever has one. `left`: what of the look stops publishing, or null for a plain puzzle. */
  look?:
    | {
        readonly open: boolean;
        readonly left: number | null;
        readonly onOpen: () => void;
      }
    | undefined;
}

/** What each step has left, as the puzzle stands, and whether an error stops it being published. */
function useLeft({ studio }: Pick<TopBarProps, "studio">): {
  left: StepsLeft;
  errors: boolean;
} {
  const document = useStudio(studio, (s) => s.document);
  const view = useStudio(studio, (s) => s.view);
  return useMemo(() => {
    const findings = findingsOf(document, view);
    return {
      left: stepsLeft(document, view, findings),
      errors: findings.errors.length > 0,
    };
  }, [document, view]);
}

export function TopBar(props: TopBarProps) {
  const { form, layout } = props;
  const { left, errors } = useLeft(props);
  if (layout.editing && form === "desktop") return <EditingBar {...props} />;
  const undo = (
    <IconButton
      label={Copy.studio.actions.undo}
      disabled={!props.canUndo}
      onClick={props.onUndo}
    >
      <ResetIcon />
    </IconButton>
  );
  return (
    <header className="st-bar">
      <IconButton label={words.back} onClick={props.onBack}>
        <ArrowLeftIcon />
      </IconButton>
      <PuzzleTitle
        studio={props.studio}
        account={props.account}
        field={props.title}
        list={props.savedList}
      />
      {form === "phone" ? (
        undo
      ) : (
        <>
          <StepRow {...props} left={left} />
          <div className="st-bar-group">
            {undo}
            <IconButton
              label={Copy.studio.actions.redo}
              disabled={!props.canRedo}
              onClick={props.onRedo}
            >
              <ResetIcon className="-scale-x-100" />
            </IconButton>
          </div>
          {!props.toolbar && <ToolSwitch studio={props.studio} />}
          <PublishButton
            studio={props.studio}
            online={props.online}
            // A warning never makes publishing wait.
            waits={errors || props.publishInReview}
            onClick={props.onPublish}
          />
        </>
      )}
      <IconButton
        label={Copy.studio.actions.commands}
        onClick={(e) => props.onCommands(e.currentTarget)}
      >
        <DotsHorizontalIcon />
      </IconButton>
    </header>
  );
}

export function IconButton({
  label,
  children,
  ...props
}: {
  label: string;
  disabled?: boolean;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6} hidden={!canHover()}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** The device first, then the account. "Saved" is never said of work the account should have and
 * does not. */
const saveWords = (save: SaveState, account: SyncNotice | null): string => {
  if (save.status === "failed") return words.notSaved;
  const there = account?.status.status ?? save.status;
  if (save.status === "saving" || there === "saving") return words.saving;
  return there === "saved" ? words.saved : words.savedHere;
};

function PuzzleTitle({
  studio,
  account,
  field,
  list,
}: {
  studio: StudioStore;
  account: SyncNotice | null;
  field: RefObject<HTMLInputElement | null>;
  list: TopBarProps["savedList"];
}) {
  const title = useStudio(studio, (s) => s.document.meta.title);
  const editable = useStudio(studio, (s) => s.editable);
  const save = useStudio(studio, (s) => s.save);
  const failed = save.status === "failed" || undefined;
  return (
    <div className="st-title">
      <input
        ref={field}
        className="st-title-field"
        aria-label={words.titleLabel}
        placeholder={Copy.studio.list.untitled}
        autoComplete="off"
        maxLength={200}
        value={title}
        readOnly={!editable}
        onChange={(e) =>
          studio.run(
            { type: "setMeta", meta: { title: e.target.value } },
            { join: "title" },
          )
        }
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
      />
      <span className="st-title-facts">
        {(editable || list?.open === true) &&
          (list === null ? (
            <span data-failed={failed}>{saveWords(save, account)}</span>
          ) : (
            <button
              type="button"
              className="st-saved"
              data-failed={failed}
              aria-expanded={list.open}
              onClick={list.toggle}
            >
              {saveWords(save, account)}
              <ChevronDownIcon aria-hidden />
            </button>
          ))}
      </span>
    </div>
  );
}

/**
 * The steps of making a puzzle, by name and in the order of work, each with how much it has left.
 * A step is a layout: the same frame with another list beside the grid. The layouts that are not
 * steps are in the menu after them.
 */
function StepRow({
  layouts,
  layout,
  onLayouts,
  left,
  look,
}: TopBarProps & { left: StepsLeft }) {
  const copy = Copy.studio.layout;
  const row = useRef<HTMLDivElement>(null);
  const mac = useMemo(() => isMacPlatform(navigator.userAgent), []);
  const other =
    look?.open === true
      ? undefined
      : [...MORE_LAYOUTS, ...layout.saved].find(
          ({ id }) => id === layout.current,
        );
  /** Look stands before Review, which is where the work ends. */
  const steps = STEPS.flatMap((step) => {
    const { id, name } = step;
    const own = {
      id: id as string,
      name,
      key: keyOfStep(step),
      count: left[id],
      current: look?.open !== true && id === layout.current,
      changed: layout.changed,
      select: () => layouts.select(id),
    };
    return id !== "review" || look === undefined
      ? [own]
      : [
          {
            id: "look",
            name: Copy.studioLook.step,
            key: LOOK_KEY,
            count: look.left,
            current: look.open,
            changed: false,
            select: look.onOpen,
          },
          own,
        ];
  });
  const said = (name: string, count: number | null): string =>
    count === null
      ? name
      : count === 0
        ? copy.nothingLeft({ name })
        : copy.left({ name, count });
  return (
    <div className="st-bar-group">
      <SegmentedTrack
        ref={row}
        role="radiogroup"
        aria-label={copy.steps}
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (by === undefined) return;
          e.preventDefault();
          // With none of them chosen, the keys start from either end.
          const i = steps.findIndex((one) => one.current);
          const from = i < 0 && by < 0 ? 0 : i;
          const next = steps[(from + by + steps.length) % steps.length]!;
          next.select();
          row.current
            ?.querySelector<HTMLElement>(`[data-layout="${next.id}"]`)
            ?.focus();
        }}
      >
        {steps.map(
          ({ id, name, count, current, changed, select, ...step }, index) => {
            const key = keyHint(step.key, mac);
            return (
              <Tooltip key={id}>
                <TooltipTrigger asChild>
                  <SegmentedOption
                    flush
                    chosen={current}
                    role="radio"
                    data-layout={id}
                    aria-checked={current}
                    aria-label={
                      current && changed
                        ? copy.current({ name: said(name, count) })
                        : said(name, count)
                    }
                    tabIndex={
                      current || (other !== undefined && index === 0) ? 0 : -1
                    }
                    onClick={select}
                  >
                    <span
                      className={cx(
                        "flex items-center gap-1.5 px-3 @max-[58.5rem]/st-bar:px-2 @max-[45rem]/st-bar:px-1",
                        look !== undefined && "@max-[50rem]/st-bar:px-1",
                      )}
                    >
                      {name}
                      {count !== null && <Left count={count} />}
                    </span>
                  </SegmentedOption>
                </TooltipTrigger>
                <TooltipContent
                  side="bottom"
                  sideOffset={6}
                  hidden={!canHover()}
                >
                  <span className="st-tip">
                    {said(name, count)}
                    {key !== null && <kbd>{key}</kbd>}
                  </span>
                </TooltipContent>
              </Tooltip>
            );
          },
        )}
      </SegmentedTrack>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant={other === undefined ? "ghost" : "secondary"}
            size="lg"
            data-more-layouts
          >
            <span
              className={cx(
                look !== undefined && "@max-[50rem]/st-bar:sr-only",
              )}
            >
              {other?.name ?? copy.more}
            </span>
            <ChevronDownIcon aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          <DropdownMenuRadioGroup
            value={look?.open === true ? "" : layout.current}
            onValueChange={(id) => layouts.select(id)}
          >
            {MORE_LAYOUTS.map(({ id, name }) => (
              <DropdownMenuRadioItem key={id} value={id}>
                {name}
              </DropdownMenuRadioItem>
            ))}
            {layout.saved.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>{copy.yours}</DropdownMenuLabel>
                {layout.saved.map(({ id, name }) => (
                  <DropdownMenuRadioItem key={id} value={id}>
                    {name}
                  </DropdownMenuRadioItem>
                ))}
              </>
            )}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => layouts.edit(true)}>
            {copy.edit}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!layout.changed}
            onSelect={() => layouts.reset()}
          >
            {copy.reset}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onLayouts}>{copy.all}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {layout.changed && look?.open !== true && (
        <IconButton label={copy.reset} onClick={() => layouts.reset()}>
          <UpdateIcon />
        </IconButton>
      )}
    </div>
  );
}

/** How much a step has left, or that it has nothing. The bar gives it up before it gives up a step. */
const Left = ({ count }: { count: number }) =>
  count === 0 ? (
    <CheckIcon
      className="text-success-text @max-[58.5rem]/st-bar:hidden"
      aria-hidden
    />
  ) : (
    <span
      className="text-caption text-text-muted @max-[58.5rem]/st-bar:hidden"
      aria-hidden
    >
      <Figures>{count.toLocaleString("en-US")}</Figures>
    </span>
  );

function EditingBar({ layouts, layout }: TopBarProps) {
  const copy = Copy.studio.layout;
  const [name, setName] = useState("");
  const [taken, setTaken] = useState(false);
  const [naming, setNaming] = useState(false);
  const current =
    [...PRESETS, ...layout.saved].find((one) => one.id === layout.current)
      ?.name ?? "";
  return (
    <header className="st-bar" data-editing>
      <div className="st-title">
        <h2 className="m-0 truncate text-body font-semibold">
          {copy.editing({ name: current })}
        </h2>
      </div>
      <Button
        variant="ghost"
        size="lg"
        disabled={!layout.changed}
        onClick={() => layouts.reset()}
      >
        {copy.reset}
      </Button>
      <Popover
        open={naming}
        onOpenChange={(open) => {
          setNaming(open);
          setTaken(false);
          setName("");
        }}
      >
        <PopoverTrigger asChild>
          <Button variant="secondary" size="lg">
            {copy.saveAs}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end">
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim() === "") return;
              if (layouts.saveAs(name)) setNaming(false);
              else setTaken(true);
            }}
          >
            <Label htmlFor="studio-layout-name">{copy.nameLabel}</Label>
            <Input
              id="studio-layout-name"
              autoFocus
              autoComplete="off"
              maxLength={40}
              value={name}
              aria-invalid={taken}
              onChange={(e) => {
                setName(e.target.value);
                setTaken(false);
              }}
            />
            {taken && (
              <p role="alert" className="m-0 text-caption text-danger-text">
                {copy.nameTaken({ name: name.trim() })}
              </p>
            )}
            <Button
              type="submit"
              variant="secondary"
              size="lg"
              disabled={name.trim() === ""}
            >
              {copy.save}
            </Button>
          </form>
        </PopoverContent>
      </Popover>
      <Button size="lg" onClick={() => layouts.edit(false)}>
        {copy.done}
      </Button>
    </header>
  );
}
