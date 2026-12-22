// The bar over an open puzzle. While a layout is being edited it says so instead, with the ways to
// finish: Reset layout, Save as new layout and Done.
import { useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import {
  ArrowLeftIcon,
  DotsHorizontalIcon,
  MixerHorizontalIcon,
  ResetIcon,
  UpdateIcon,
} from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/studio";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useSession, useStudio } from "../contracts";
import type { SaveState, StudioStore, Tool } from "../contracts";
import { LayoutPicture } from "../layout/LayoutPicture";
import type { DeskState, LayoutStore } from "../layout/layoutStore";
import { PRESETS } from "../layout/presets";

const words = Copy.studio.editor;

export interface TopBarProps {
  studio: StudioStore;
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
  onCommands: (from: HTMLElement) => void;
  onPublish: () => void;
}

export function TopBar(props: TopBarProps) {
  const { form, layout } = props;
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
      <PuzzleTitle studio={props.studio} field={props.title} />
      {form === "phone" ? (
        undo
      ) : (
        <>
          <LayoutRow {...props} />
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
          <ToolSwitch studio={props.studio} />
          <Button variant="secondary" size="lg" onClick={props.onPublish}>
            {words.publish}
          </Button>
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

function IconButton({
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
      <TooltipContent side="bottom" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

const saveWords = (save: SaveState): string =>
  save.status === "saved"
    ? words.saved
    : save.status === "saving"
      ? words.saving
      : words.notSaved;

function PuzzleTitle({
  studio,
  field,
}: {
  studio: StudioStore;
  field: RefObject<HTMLInputElement | null>;
}) {
  const title = useStudio(studio, (s) => s.document.meta.title);
  const editable = useStudio(studio, (s) => s.editable);
  const numbers = useStudio(studio, (s) => s.view.numbers);
  const save = useStudio(studio, (s) => s.save);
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
        <span className="truncate">
          {words.progress({
            filled: numbers.filledEntries,
            total: numbers.wordCount,
          })}
        </span>
        {editable && (
          <span data-failed={save.status === "failed" || undefined}>
            {saveWords(save)}
          </span>
        )}
      </span>
    </div>
  );
}

function LayoutRow({ layouts, layout, onLayouts }: TopBarProps) {
  const copy = Copy.studio.layout;
  const row = useRef<HTMLDivElement>(null);
  const all = [...PRESETS, ...layout.saved];
  return (
    <div className="st-bar-group">
      <div
        ref={row}
        role="radiogroup"
        aria-label={copy.title}
        className="st-segments"
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (by === undefined) return;
          e.preventDefault();
          const i = all.findIndex((one) => one.id === layout.current);
          const next = all[(i + by + all.length) % all.length]!;
          layouts.select(next.id);
          row.current
            ?.querySelector<HTMLElement>(`[data-layout="${next.id}"]`)
            ?.focus();
        }}
      >
        {all.map(({ id, name }) => {
          const current = id === layout.current;
          return (
            <Tooltip key={id}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  role="radio"
                  data-layout={id}
                  className="st-segment"
                  aria-checked={current}
                  aria-label={
                    current && layout.changed ? copy.current({ name }) : name
                  }
                  tabIndex={current ? 0 : -1}
                  onClick={() => layouts.select(id)}
                >
                  <LayoutPicture layout={layouts.layoutFor(id)} />
                  {current && <span className="st-segment-name">{name}</span>}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={6} hidden={current}>
                {name}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
      <IconButton label={copy.all} onClick={onLayouts}>
        <MixerHorizontalIcon />
      </IconButton>
      {layout.changed && (
        <IconButton label={copy.reset} onClick={() => layouts.reset()}>
          <UpdateIcon />
        </IconButton>
      )}
    </div>
  );
}

function ToolSwitch({ studio }: { studio: StudioStore }) {
  const tool = useSession(studio.session, (s) => s.tool);
  const set = (next: Tool): void => studio.session.set({ tool: next });
  const tools: readonly Tool[] = ["select", "blackSquares"];
  return (
    <div
      role="radiogroup"
      aria-label={words.tool.label}
      className="st-segments"
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        const next = tool === "select" ? "blackSquares" : "select";
        set(next);
        e.currentTarget
          .querySelector<HTMLElement>(`[data-tool="${next}"]`)
          ?.focus();
      }}
    >
      {tools.map((one) => (
        <button
          key={one}
          type="button"
          role="radio"
          data-tool={one}
          className="st-segment"
          aria-checked={tool === one}
          tabIndex={tool === one ? 0 : -1}
          onClick={() => set(one)}
        >
          {words.tool[one]}
        </button>
      ))}
    </div>
  );
}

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
        <span className="st-title-facts">{copy.editingHint}</span>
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
