// Which animals stand on the floor: one of each kind, on the last puzzle whose rarest title is its own.

import CrossyCrews
import CrossyFloor

enum FloorStands {
    /// `plan` has the puzzles' own order, which is the order they were laid in.
    static func on(_ puzzles: [FloorPuzzle], _ plan: FloorPlan) -> [FloorWorld.Standing] {
        let on = standingOn(leads: puzzles.map { $0.lead?.kind })
        return on.sorted { $0.value < $1.value }.compactMap { kind, number in
            let index = number - 1
            return puzzles[index].spot(on: plan.slabs[index]).map { .init(kind: kind, slab: index, spot: $0) }
        }
    }
}
