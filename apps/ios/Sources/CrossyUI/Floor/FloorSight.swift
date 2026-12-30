// What a crew's floor is being looked at for, told by whoever moves it (FloorSurface) and read by whatever says it:
// the card under the floor, and a screen reader.

import CrossyFloor
import Observation

@MainActor
@Observable
final class FloorSight {
    /// Puzzles are by their place in the plan, which is one less than their number.
    enum Looking: Equatable {
        case puzzle(Int)
        /// An animal, on the puzzle it stands for.
        case animal(Int)
        /// The table, turned to when so many were solved.
        case table(Int)
    }
    var looking: Looking?
    /// The puzzle in the hand, or on its way there.
    var held: Int?
    /// How many of its squares are in, while it is played.
    var placed: Int?
    /// It is being pressed.
    var isPressed = false
    /// The whole floor plays.
    var isPlaying = false
    /// The month that has the light (FloorMonths).
    var month: Int?
    /// Only some of the floor is in view.
    var isNear = false
    var hasSound = false
    /// The bell has just been pressed, and the card says what that did.
    var hasRung = false
    /// The table is up, and not turned: the card says that it can be.
    var isTableFresh = false

    /// Air hockey, while its wall is up: whoever has the far end, by the title it stands for, and the score.
    struct Hockey: Equatable {
        var kind: String?
        var score = HockeyScore()
        /// Whether the reader has won, once somebody has.
        var hasWon: Bool?
    }
    var hockey: Hockey?

    /// Seconds that the first frame has been waited for. None once it has come.
    var waited = 0.0
    /// None will. The puzzles are shown as a list.
    var hasGivenUp = false
    /// Each step on the way to the first frame. Debug builds only.
    var steps: [String] = []

    /// Set only when it is another, so that nothing is told twice.
    func set<Value: Equatable>(_ path: ReferenceWritableKeyPath<FloorSight, Value>, _ value: Value) {
        if self[keyPath: path] != value { self[keyPath: path] = value }
    }
}
