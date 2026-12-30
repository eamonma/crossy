// What the floor would have had painted last, for a spec with a stand-in for the painter. Apart from the rest, since the
// stand-in is made before the stage is loaded.
import type { Scene } from "../painter";

export const painted: { scene: Scene | null } = { scene: null };
