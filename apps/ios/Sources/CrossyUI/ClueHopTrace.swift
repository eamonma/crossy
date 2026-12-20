// The Solving page's clue hop (design/settings/UX.md, "Solving", Between clues): three
// stacked across clues on a 4 by 3 grid, the middle one the full word HOPS, the cursor
// starting on the first square. Truth by construction, like SolvingTrace: the steps run
// through BoardNavigation's tabTarget and backspaceTarget (CrossyEngine's rules, the ones
// every room drives) and the view draws whatever comes back.
//
// Next clue runs until the cursor reaches the third clue, then Backspace runs once on its
// empty first square. Skip finished clues decides whether Next clue stops on HOPS; Backspace
// into previous word decides whether Backspace goes back to the end of HOPS, clearing the S,
// or stays put. The web twin is apps/web/src/ui/settings/clueHop.ts.

import CrossyStore

public struct ClueHopTrace: Equatable, Sendable {
    public enum Kind: Equatable, Sendable {
        case nextClue
        case backspace
    }

    /// One move: the cursor goes from `from` to `to`; a Backspace `clears` the square it
    /// lands on when that square held a letter.
    public struct Step: Equatable, Sendable {
        public let from: Int
        public let to: Int
        public let kind: Kind
        public let clears: Int?

        public init(from: Int, to: Int, kind: Kind, clears: Int?) {
            self.from = from
            self.to = to
            self.kind = kind
            self.clears = clears
        }
    }

    /// One drawable moment: where the cursor sits and which squares Backspace has cleared.
    public struct Frame: Equatable, Sendable {
        public let cursor: Int
        public let cleared: Set<Int>

        public init(cursor: Int, cleared: Set<Int>) {
            self.cursor = cursor
            self.cleared = cleared
        }
    }

    public static let cols = 4
    public static let rows = 3
    /// The full word on the middle row.
    public static let word: [String] = ["H", "O", "P", "S"]
    public static let full: Set<Int> = [4, 5, 6, 7]
    /// The cursor starts on the first square, across.
    public static let start = 0

    static let geometry = BoardNavigation.Geometry(cols: cols, rows: rows, blocks: [])
    /// The third clue's first square: Next clue runs until it lands there.
    private static let lastRowStart = cols * (rows - 1)
    /// A guard, never reached: one Next clue per clue in the cycle is more than it takes.
    private static let tabCap = rows + cols

    public let steps: [Step]

    public init(prefs: BoardNavigation.NavigationPrefs) {
        var cursor = Self.start
        var isAcross = true
        var steps: [Step] = []
        while cursor < Self.lastRowStart && steps.count < Self.tabCap {
            let landing = BoardNavigation.tabTarget(
                Self.geometry, isAcross: isAcross, from: cursor, forward: true,
                filled: Self.full, prefs: prefs)
            steps.append(Step(from: cursor, to: landing.cell, kind: .nextClue, clears: nil))
            cursor = landing.cell
            isAcross = landing.isAcross
        }
        let back = BoardNavigation.backspaceTarget(
            Self.geometry, isAcross: isAcross, from: cursor, filled: Self.full, prefs: prefs)
        steps.append(
            Step(
                from: cursor, to: back.cell, kind: .backspace,
                clears: Self.full.contains(back.cell) ? back.cell : nil))
        self.steps = steps
    }

    /// The diagram after `count` moves (clamped): the cursor where the last drawn move
    /// landed, and the squares a drawn Backspace cleared.
    public func frame(after count: Int) -> Frame {
        let n = min(max(count, 0), steps.count)
        let drawn = steps.prefix(n)
        return Frame(
            cursor: drawn.last?.to ?? Self.start,
            cleared: Set(drawn.compactMap(\.clears)))
    }

    /// The finished diagram, the page's resting state.
    public var finished: Frame { frame(after: steps.count) }
}
