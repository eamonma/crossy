// What a wide window is asked, and what it answers. A layout is one pure function from the first to the second
// (design/solve/UX.md, "A wide window"), so a layout can be checked at every size without a screen, and a new one
// touches no other. It is asked about the window and never about the device. It is never given a clue, a person or a
// letter, so none of them can move anything (L2), and it is told whether there are keys and never why.

import CoreGraphics

/// The question.
struct WideWindow: Equatable, Sendable {
    /// What the room has to stand in it besides the board.
    enum Holds: Equatable, Sendable {
        /// The letter keys, and everything there is with no keys.
        case keys
        /// The puzzle with no letter keys: they are away, or nobody here can type.
        case noKeys
        /// The finished room's story.
        case story
    }

    let screen: CGSize
    let safeArea: SolveSafeArea
    let textSize: SlotTextSize
    let rows: Int
    let cols: Int
    let holds: Holds

    func holding(_ holds: Holds) -> WideWindow {
        WideWindow(screen: screen, safeArea: safeArea, textSize: textSize, rows: rows, cols: cols, holds: holds)
    }
}

extension WideWindow.Holds {
    /// The one place the letter keys meet the rest of the room: somebody who may not type has none.
    init(surface: PostGameSurface, status: RoomStatus, isWatching: Bool, areKeysShown: Bool) {
        if surface.showsEndgame {
            self = .story
        } else if status == .ongoing, !isWatching, areKeysShown {
            self = .keys
        } else {
            self = .noKeys
        }
    }
}

/// The answer: where everything stands, in the window's own points.
struct WidePlaces: Equatable, Sendable {
    struct Letters: Equatable, Sendable {
        let x: CGFloat
        let y: CGFloat
        let width: CGFloat
        let keyHeight: CGFloat
        /// From the top of a row to the top of the next.
        let rowPitch: CGFloat

        func row(_ index: Int) -> CGRect {
            CGRect(x: x, y: y + rowPitch * CGFloat(index), width: width, height: keyHeight)
        }
    }

    enum ClueSetter: Equatable, Sendable {
        /// The phone's clue bar, which opens the clue list.
        case room
        /// The layout sets the clue itself, beside the board.
        case layout
    }

    /// The largest rectangle the board may take. It sits on the rectangle's floor, in its middle.
    var board: CGRect
    /// Where the clue is, and with no `says` where whatever has the clue's words for a moment stands.
    var clue: CGRect
    var clueSetter = ClueSetter.room
    /// Where what is said for a moment stands, in a layout that keeps it off the clue. Nil is the clue's own place.
    var says: CGRect?
    /// The lists of clues, for a layout that has them in sight.
    var lists: CGRect?
    /// How many of the system's text sizes the clue's type is over a phone's.
    var typeSteps = 0
    /// Nil wherever the window holds no keys.
    var letters: Letters?
    /// The button that puts the keys away and brings them back. Nil where there is no room for it.
    var keysButton: CGRect?
    var verbs: CGRect
    /// The verbs are three over three (VerbBlock), and the keys button is the sixth key of them.
    var verbsAreInTwoRows = false
    /// What is said to somebody with no keys at all: that they are watching, or that the room has ended.
    var words: CGRect
    /// The finished room's story.
    var story: CGRect
    /// What a printed page has besides (PaperPlaces). Nil in a layout that is none.
    var paper: PaperSheet?
}
