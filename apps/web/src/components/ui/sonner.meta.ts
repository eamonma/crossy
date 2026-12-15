import type { ComponentMeta } from "./component-meta";

export const toasterMeta = {
  component: "Toaster",
  whenNotToUse: [
    {
      when: "Feedback about a control that is still under the pointer: a Copy button that copied, a toggle that saved.",
      why: "The answer belongs where the person is looking. A toast at the bottom of the screen pulls their eye away from the control that caused it.",
      instead:
        "Answer on the control itself, the way CopyButton swaps its label to Copied.",
    },
    {
      when: "An error about an action whose surface is still open: a popover's Remove, a dialog's End game, a form's Save.",
      why: "A toast outlives the context and can time out before it is read; the surface that failed is the place to say so and to try again.",
      instead: "InlineError under the action that failed.",
    },
    {
      when: "An ongoing state: reconnecting, offline, a vote in progress.",
      why: "A toast times out while the state is still true, and a second one stacks when it changes.",
      instead:
        "A status that lasts as long as the state does, like the room's Reconnecting… pill and the header lamp.",
    },
  ],
  aliases: ["toast", "snackbar", "sonner", "notification"],
  example: `<Toaster />

toast({
  id: "copied-inviteLink",
  tone: "success",
  message: Copy.room.share.linkCopied,
});`,
} satisfies ComponentMeta;
