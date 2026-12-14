import type { ComponentMeta } from "./component-meta";

// Button does not list "button" under `replaces`: a raw <button> is right for the bespoke
// controls named below and wrong only for a plain labelled or icon action.
export const buttonMeta = {
  component: "Button",
  whenNotToUse: [
    {
      when: "The control is a key, a grid hit target or a drop zone: an on-screen keyboard key, a cell overlay, the file drop area.",
      why: "Button brings a control height, side padding, a radius and a press nudge. These controls take their size from a grid or a touch target and draw their own states.",
      instead:
        'A raw <button type="button"> with the focus-visible ring. A plain labelled or icon action is not bespoke and takes Button.',
    },
    {
      when: "The control is a row or a segment of a larger control: a clue row, a room card, a tab, a segmented option.",
      why: "The row is full width, wraps its text and marks selection its own way. Button centres one nowrap label.",
      instead:
        'A raw <button type="button"> inside the list, tab or radio group that owns the roles and state.',
    },
    {
      when: "The trigger is another component made pressable: the avatar stack, a single avatar, the logo that goes home.",
      why: "The child is the whole visual. Button's padding, height and hover fill would frame it.",
      instead:
        'A raw <button type="button"> with an aria-label, wrapped around the component.',
    },
    {
      when: "The element is a backdrop that dismisses what sits above it.",
      why: "It fills the viewport and has no label or chrome.",
      instead:
        'A raw <button type="button"> with an aria-label, or the overlay Dialog and Sheet already provide.',
    },
    {
      when: "The action goes to another URL: the terms page, a sign-in page.",
      why: "A button has no href, so it cannot open in a new tab and is not announced as a link.",
      instead:
        "An <a>. When the link must look like a call to action, <Button asChild> around the <a>.",
    },
    {
      when: 'Reaching for variant="link" for a quiet text action: retry, show more, leave.',
      why: "The stock link variant is gold and underlines only on hover, and nothing uses it. The app's text action is muted with a dashed underline.",
      instead:
        'variant="quietLink". It takes no size; set font size, weight or colour through className where the sentence around it differs.',
    },
    {
      when: 'Adding a second variant="default" to a view that already has one.',
      why: "The gold fill marks the one primary action on a surface. Two compete.",
      instead:
        'variant="secondary" for the other action, or "ghost" for a dismiss.',
    },
  ],
  limits: {
    maxLabelChars: 21,
    maxPerView: { prop: "variant", value: "default", max: 1 },
  },
  example: `<Button variant="ghost" onClick={() => navigate(homeHref(params))}>
  {Copy.create.cancel}
</Button>
<Button
  variant="default"
  onClick={() => void submit()}
  disabled={raw.trim() === "" || creating}
>
  {creating ? Copy.create.creating : Copy.create.submit}
</Button>`,
} satisfies ComponentMeta;
