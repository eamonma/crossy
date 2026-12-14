import type { ComponentMeta } from "./component-meta";

export const avatarMeta = {
  component: "Avatar",
  whenNotToUse: [
    {
      when: "Showing a row of overlapping faces for who is in a room, with a +N count.",
      why: "AvatarGroup and AvatarGroupCount ring on the page colour and have no call sites. The app's stack sits on the panel face and decides which members show.",
      instead: "AvatarStack from ui/primitives.tsx.",
    },
  ],
  limits: { maxLabelChars: 1 },
  example: `<Avatar size="sm">
  <AvatarFallback className="bg-gold-4 text-gold-11">
    {initial}
  </AvatarFallback>
</Avatar>`,
} satisfies ComponentMeta;
