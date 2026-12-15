import type { ComponentMeta } from "./component-meta";

export const sheetMeta = {
  component: "Sheet",
  whenNotToUse: [
    {
      when: "The content is a short confirm or a small form.",
      why: "A sheet is an edge-anchored panel for tall content on a phone. A two-button question does not fill it.",
      instead: "Dialog.",
    },
  ],
  // Abridged from the call site: the branch without the analysis tabs.
  example: `<Sheet open={open} onOpenChange={(next) => !next && onClose()}>
  <SheetContent
    side="bottom"
    showCloseButton={false}
    className="md:hidden gap-0 p-0 rounded-t-2xl data-[side=bottom]:h-[75dvh]"
  >
    <SheetHeader className="relative flex-row items-center justify-between gap-0 p-0 pl-4 pr-2 pt-3 pb-1">
      <SheetTitle className="font-display text-lead font-medium">
        {Copy.solve.clueList.title}
      </SheetTitle>
      <SheetClose asChild>
        <Button variant="ghost" size="icon-sm" aria-label={Copy.shell.close}>
          <Cross2Icon />
        </Button>
      </SheetClose>
    </SheetHeader>
    {cluesBody}
  </SheetContent>
</Sheet>`,
} satisfies ComponentMeta;
