import type { ComponentMeta } from "./component-meta";

export const tooltipMeta = {
  component: "Tooltip",
  whenNotToUse: [],
  example: `<Tooltip>
  <TooltipTrigger asChild>{button}</TooltipTrigger>
  <TooltipContent
    side="right"
    align="center"
    hidden={state !== "collapsed" || isMobile}
    {...tooltip}
  />
</Tooltip>`,
} satisfies ComponentMeta;
