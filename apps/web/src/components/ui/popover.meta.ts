import type { ComponentMeta } from "./component-meta";

export const popoverMeta = {
  component: "Popover",
  whenNotToUse: [
    {
      when: "The person must answer before anything else happens: end the game, remove a player, delete the account.",
      why: "A popover closes on any outside click and leaves the page live, so a destructive confirm can be dismissed by accident or acted around.",
      instead: "Dialog.",
    },
  ],
  example: `<Popover open={door === "game"} onOpenChange={opener("game")}>
  <PopoverTrigger asChild>
    <Button
      variant="secondary"
      size="sm"
      data-part="clock"
      className="hit-target-y"
      aria-label={clockLabel}
    >
      <ClockGlyph mark={clockMark(status, sync)} />
      <span data-part="time">{timer}</span>
    </Button>
  </PopoverTrigger>
  <PopoverContent align="end" className="w-[17rem] gap-3">
    <ClockPanel timer={timer} actions={roomActions} admin={admin} hostHere={hostHere} />
  </PopoverContent>
</Popover>`,
} satisfies ComponentMeta;
