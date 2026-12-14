import type { ComponentMeta } from "./component-meta";

export const dialogMeta = {
  component: "Dialog",
  whenNotToUse: [
    {
      when: "The content belongs to the control that opened it and the page can stay live behind it: share, the roster, room actions.",
      why: "A dialog blocks the page and takes the centre of the screen for something the person may only glance at.",
      instead: "Popover.",
    },
    {
      when: "The content is a tall panel on a phone: the clue list.",
      why: "A centred dialog wastes a small screen and cannot be reached with a thumb.",
      instead: 'Sheet with side="bottom".',
    },
  ],
  example: `<Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>{Copy.check.confirm.title}</DialogTitle>
      <DialogDescription>{Copy.check.confirm.body}</DialogDescription>
    </DialogHeader>
    <DialogFooter>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setConfirmOpen(false)}
      >
        {Copy.check.confirm.cancel}
      </Button>
      <Button
        variant="default"
        size="sm"
        onClick={() => {
          actions.onCheckPuzzle();
          setConfirmOpen(false);
        }}
      >
        {Copy.check.confirm.action}
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>`,
} satisfies ComponentMeta;
