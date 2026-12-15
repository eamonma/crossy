import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Stock tailwind-merge only knows the t-shirt font sizes, so it classes this theme's role
// sizes (text-caption..text-display, TOKENS.md) as text *colors* and drops the size whenever
// a real color shares the merge: every cn-built recipe (button, badge, CapsLabel) would
// silently lose its font size. Declaring the roles puts sizes and colors in separate groups.
// The deprecated numbered steps stay listed while they still build.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "caption",
            "ui",
            "body",
            "lead",
            "title",
            "masthead",
            "display",
            "0",
            "1",
            "2",
            "3",
            "4",
            "5",
            "6",
            "7",
            "8",
            "9",
            "display-sm",
            "display-md",
            "display-lg",
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
