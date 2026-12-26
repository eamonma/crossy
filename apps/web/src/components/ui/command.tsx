"use client";

import * as React from "react";
import { Command as CommandPrimitive } from "cmdk";
import { CheckIcon } from "@radix-ui/react-icons";
import { SquareIcon } from "../../ui/SquareIcon";

import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn(
        "flex size-full flex-col overflow-hidden bg-panel text-text",
        className,
      )}
      {...props}
    />
  );
}

/** The menu as a dialog: the title and description are spoken only. */
function CommandDialog({
  title,
  description,
  children,
  className,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof Dialog> & {
  title: string;
  description: string;
  className?: string;
  onCloseAutoFocus?: React.ComponentProps<
    typeof DialogContent
  >["onCloseAutoFocus"];
}) {
  return (
    <Dialog {...props}>
      <DialogContent
        className={cn(
          "top-[18vh] translate-y-0 gap-0 overflow-hidden rounded-5 p-0 sm:max-w-[38rem]",
          className,
        )}
        showCloseButton={false}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** The search field. `leading` replaces the search glyph, such as a page's back button. */
function CommandInput({
  className,
  leading,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input> & {
  leading?: React.ReactNode;
}) {
  return (
    <div
      data-slot="command-input-wrapper"
      className="flex h-8 items-center gap-3 border-b border-border px-4"
    >
      {leading ?? (
        <SquareIcon
          name="search"
          className="size-4 shrink-0 text-text-subtle"
        />
      )}
      <CommandPrimitive.Input
        data-slot="command-input"
        className={cn(
          "h-full w-full min-w-0 bg-transparent text-3 text-text outline-none placeholder:text-text-subtle disabled:cursor-not-allowed",
          className,
        )}
        {...props}
      />
    </div>
  );
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        "max-h-[min(26rem,60vh)] scroll-py-2 overflow-x-hidden overflow-y-auto overscroll-contain p-2 outline-none",
        className,
      )}
      {...props}
    />
  );
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn("py-6 text-center text-2 text-text-muted", className)}
      {...props}
    />
  );
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        "overflow-hidden text-text not-first:mt-2 **:[[cmdk-group-heading]]:truncate **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:pt-1 **:[[cmdk-group-heading]]:pb-1.5 **:[[cmdk-group-heading]]:text-1 **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-text-subtle",
        className,
      )}
      {...props}
    />
  );
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn("-mx-2 my-2 h-px bg-border", className)}
      {...props}
    />
  );
}

/** A row. `checked` marks the current choice with a trailing check. */
function CommandItem({
  className,
  children,
  checked = false,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item> & {
  checked?: boolean;
}) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      data-checked={checked ? "true" : undefined}
      className={cn(
        "group/command-item relative flex cursor-default items-center gap-3 rounded-3 px-2 py-2 text-2 text-text outline-hidden select-none data-[disabled=true]:pointer-events-none data-[disabled=true]:text-text-subtle data-[selected=true]:bg-fill-quiet [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:text-text-muted [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      {checked && <CheckIcon aria-hidden className="ml-auto" />}
    </CommandPrimitive.Item>
  );
}

/** Quiet text at a row's end: a shortcut, a count, a time. */
function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        "ml-auto shrink-0 font-mono text-1 text-text-subtle tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
};
