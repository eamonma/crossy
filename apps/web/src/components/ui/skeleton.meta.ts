import type { ComponentMeta } from "./component-meta";

export const skeletonMeta = {
  component: "Skeleton",
  whenNotToUse: [],
  example: `<div className={roomCard.frame} data-testid="room-card">
  <div className={roomCard.face}>
    <Skeleton className={cx(roomCard.art, "aspect-square")} />
  </div>
  <div className={roomCard.body}>
    <SkeletonText className={roomCard.name} bar="w-3/5" />
    <SkeletonText className={roomCard.facts} bar="w-2/5" />
  </div>
</div>`,
} satisfies ComponentMeta;
