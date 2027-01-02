import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  // Control text sits one step below prose (text-caption; lg, the gate CTAs, opts up to text-ui)
  // so buttons read as controls, not sentences. Heights are rem literals, not h-N
  // utilities: this theme's Radix spacing steps make h-5..h-9 resolve to 24/32/40/48/64px,
  // so a stock shadcn h-7 quietly renders 40px. Targets: default 28, sm 24, xs 20, lg 36.
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-caption font-medium whitespace-nowrap transition-all select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      variant: {
        // The one gold CTA per screen. White glyph, no scale, darkens on hover (was
        // BUTTON_VARIANT.solid).
        default: "bg-primary text-primary-foreground hover:bg-solid-hover",
        // The strong ink CTA (sign-in): a dark face on light, a light face on dark, so it
        // flips with the theme and reads as the primary action without spending the gold.
        inverse: "bg-text text-background hover:bg-text/85",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        // The panel recipe as a control: warm face, hairline, quiet hover tint (was
        // BUTTON_VARIANT.soft).
        secondary:
          "border border-border bg-card text-card-foreground hover:bg-sand-3 aria-expanded:bg-sand-3",
        // Chromeless: nav, back, icon actions (was BUTTON_VARIANT.ghost).
        ghost:
          "text-muted-foreground hover:bg-sand-3 hover:text-foreground aria-expanded:bg-sand-3 aria-expanded:text-foreground",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30",
        // The quiet text action: muted, dashed underline, ink on hover (retry, show more,
        // leave). It reads as a link, so it sheds the control chrome: no border, no nowrap,
        // no press nudge here, and no height or side padding (the compound variant below,
        // which has to land after the size classes). It takes no `size`; a call site sets
        // font size, weight and colour through className where its sentence differs.
        quietLink:
          "border-0 whitespace-normal text-text-muted underline decoration-dashed underline-offset-4 hover:text-text active:not-aria-[haspopup]:translate-y-0",
      },
      size: {
        default:
          "h-[1.75rem] gap-1 px-2 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5",
        xs: "h-[1.25rem] gap-1 rounded-[min(var(--radius-md),10px)] px-1.5 in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-[1.5rem] gap-1 rounded-[min(var(--radius-md),12px)] px-1.5 in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1",
        lg: "h-[2.25rem] gap-1.5 px-3 text-ui has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-4",
        // As large, in a narrow panel: its words take another line where the text is so large
        // that the panel is narrower than they are.
        "lg-wrap":
          "min-h-[2.25rem] max-w-full gap-1.5 px-3 py-1 text-ui whitespace-normal [&_svg:not([class*='size-'])]:size-4",
        icon: "size-[1.75rem]",
        "icon-xs":
          "size-[1.25rem] rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-[1.5rem] rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        // The one touch-first square (mobile clue-bar steppers): a thumb target, so the
        // icon scales up with it, and a 44px tap box past its 36px face, set low under the
        // toolbar's (hit-target, hit-target-low, styles.css), so the bar keeps its height. It
        // stands at the edge of things, so its ring is inside.
        "icon-lg":
          "hit-target hit-target-low focus-inset size-[2.25rem] [&_svg:not([class*='size-'])]:size-4",
      },
    },
    compoundVariants: [{ variant: "quietLink", class: "h-auto px-0" }],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
