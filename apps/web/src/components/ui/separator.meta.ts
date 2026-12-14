import type { ComponentMeta } from "./component-meta";

export const separatorMeta = {
  component: "Separator",
  whenNotToUse: [
    {
      when: "Ruling off sections anywhere in the app's own surfaces.",
      why: "Separator is a solid line that only the generated sidebar wraps (SidebarSeparator), and nothing renders that. The app's rule is the dashed one.",
      instead: "Divider from ui/primitives.tsx.",
    },
  ],
  example: `<Separator
  data-slot="sidebar-separator"
  data-sidebar="separator"
  className={cn("mx-2 w-auto bg-sidebar-border", className)}
  {...props}
/>`,
} satisfies ComponentMeta;
