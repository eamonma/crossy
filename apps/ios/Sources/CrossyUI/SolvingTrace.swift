// The Solving page's route trace (design/settings/UX.md, "Solving"): the word CROSS on
// a five-square strip, R and S prefilled, typing starting on the O. Truth by
// construction: the steps are never authored. This type types the word into a
// synthetic grid through the real prefs-aware advance (BoardNavigation.typingAdvance,
// which is CrossyEngine's rule, the one every room drives) and records where the cursor
// lands after each letter. The view draws whatever comes back, so a change to the
// navigation rule moves the diagram with it.
//
// The synthetic grid is one row: the word in squares 0 to 4, a block at 5, and a second
// across clue at 6 to 8, so a Next clue move has somewhere to land. The second clue is
// empty, so the Tab order the next-clue move walks lands on its first square.

import CrossyStore

public struct SolvingTrace: Equatable, Sendable {
    /// Where the cursor lands after a keystroke: a square of the word (0 to 4), or the
    /// first square of the next clue (drawn as the detached square after the word).
    public enum Landing: Equatable, Sendable {
        case square(Int)
        case nextClue
    }

    /// One keystroke: the letter lands in `typed`, then the cursor moves to `landing`.
    /// `isEndOfWord` marks the move the end-of-word rule made (no forward square was
    /// left in the word); the view arcs it below the word, the in-word hops above.
    public struct Step: Equatable, Sendable {
        public let typed: Int
        public let landing: Landing
        public let isEndOfWord: Bool

        public init(typed: Int, landing: Landing, isEndOfWord: Bool) {
            self.typed = typed
            self.landing = landing
            self.isEndOfWord = isEndOfWord
        }
    }

    /// One drawable moment: the squares holding a letter and where the cursor sits.
    public struct Frame: Equatable, Sendable {
        public let filled: Set<Int>
        public let cursor: Landing

        public init(filled: Set<Int>, cursor: Landing) {
            self.filled = filled
            self.cursor = cursor
        }
    }

    /// The word on the strip.
    public static let word: [String] = ["C", "R", "O", "S", "S"]
    /// R and the first S stand filled before typing starts.
    public static let prefilled: Set<Int> = [1, 3]
    /// Typing starts on the O.
    public static let start = 2

    /// The synthetic grid: the word, a block, then the next clue.
    static let geometry = BoardNavigation.Geometry(cols: 9, rows: 1, blocks: [5])
    /// Past this many keystrokes the trace stops regardless (a guard, never reached: every
    /// rule ends the word within its five squares).
    private static let keystrokeCap = 8

    public let steps: [Step]

    public init(prefs: BoardNavigation.NavigationPrefs) {
        var filled = Self.prefilled
        var cursor = Self.start
        var steps: [Step] = []
        while steps.count < Self.keystrokeCap {
            // Skip off steps onto the prefilled S, so that keystroke is an overwrite.
            let hadLetter = filled.contains(cursor)
            filled.insert(cursor)
            let next = BoardNavigation.typingAdvance(
                Self.geometry, isAcross: true, from: cursor, filled: filled,
                hadLetter: hadLetter, prefs: prefs)
            let inWord = next.isAcross && Self.word.indices.contains(next.cell)
            let landing: Landing = inWord ? .square(next.cell) : .nextClue
            // An in-word hop moves forward inside the word; anything else (a wrap back,
            // a stay on a full word, a jump to another clue) is the end-of-word rule.
            let endOfWord = !inWord || next.cell <= cursor
            steps.append(Step(typed: cursor, landing: landing, isEndOfWord: endOfWord))
            if endOfWord { break }
            cursor = next.cell
        }
        self.steps = steps
    }

    /// The diagram after `count` keystrokes (clamped to the trace): each typed square
    /// holds its letter and the cursor sits where the last keystroke sent it.
    public func frame(after count: Int) -> Frame {
        let n = min(max(count, 0), steps.count)
        var filled = Self.prefilled
        for step in steps.prefix(n) { filled.insert(step.typed) }
        let cursor = n == 0 ? Landing.square(Self.start) : steps[n - 1].landing
        return Frame(filled: filled, cursor: cursor)
    }

    /// The finished diagram, the page's resting state.
    public var finished: Frame { frame(after: steps.count) }
}
