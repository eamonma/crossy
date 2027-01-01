// The timeline past its last row. Under Finished board come what everyone was like and the next puzzle,
// on the same page and under the same finger (EndgamePageScroll), so the page can be drawn further up than
// the log goes. The log's own place, and the board read off it, stop at the last row: past it the board is
// finished.
//
// At rest the page is drawn up until Finished board stands one row down from the top, the row before it
// in sight and fading above it, which is how the page says that it goes up. Pure: the page's measures in,
// places out, in points past the log's last row.

import CoreGraphics
import CrossyCopy
import CrossyDesign
import Foundation
import SwiftUI

struct EndgameTail: Equatable {
    /// How far the page is drawn up at rest, and at its end.
    let home: CGFloat
    let most: CGFloat
    /// How little it may be drawn up where a finger leaves it: home, or on a tall page not at all.
    let least: CGFloat

    /// Nothing under Finished board: it stands on the line, as every other row does.
    static let none = EndgameTail(home: 0, most: 0, least: 0)

    /// The space between what everyone was like and the next puzzle. The first of them begins at the foot of
    /// Finished board's row, whose own air is the notch between the two.
    static let gap: CGFloat = 24

    private init(home: CGFloat, most: CGFloat, least: CGFloat) {
        self.home = home
        self.most = most
        self.least = least
    }

    /// `line` is where a row at rest is read, `clear` what the running line holds at the top of the page,
    /// `row` a row's height, `hang` and `end` where Finished board meets the line and how tall it is,
    /// `tail` the height of what follows it, and `floor` the lowest the end of the page may rest.
    /// `isTall`: a page beside the board, whose line is far down it. Finished board goes up no further than what
    /// follows needs, and a finger may leave the page anywhere on the way.
    init(
        line: CGFloat, clear: CGFloat, row: CGFloat, hang: CGFloat, end: CGFloat, tail: CGFloat, floor: CGFloat,
        isTall: Bool = false
    ) {
        guard tail > 0 else {
            self = .none
            return
        }
        // Never lower than the line: a short page keeps what it can of the row before.
        let top = max(0, line - (clear + row + hang))
        let needed = line - hang + end + tail - floor
        home = isTall ? max(0, min(top, needed)) : top
        most = max(home, needed)
        least = isTall ? 0 : home
    }

    // MARK: - What a press or a screen reader brings into sight

    /// Where the page goes from `past` to bring what a press put up into sight: far enough for its foot at
    /// `foot` to come up to `floor`, and where there is a `head` to keep, no further than leaves that under
    /// `clear`.
    func shows(foot: CGFloat, floor: CGFloat, head: CGFloat? = nil, clear: CGFloat = 0, from past: CGFloat) -> CGFloat {
        min(most, past + max(0, min(foot - floor, head.map { $0 - clear } ?? .infinity)))
    }

    /// Where the page goes from `past` for a row that began `was` down the tail and now runs from `head` to
    /// `foot`: nowhere under the finger that pressed it, but far enough up for its foot. `top` is where the
    /// tail begins with the page not drawn up at all.
    func holds(
        was: CGFloat, head: CGFloat, foot: CGFloat, top: CGFloat, floor: CGFloat, clear: CGFloat, from past: CGFloat
    ) -> CGFloat {
        let held = past + head - was
        let under = top - held + foot - floor
        return min(most, max(least, held + max(0, min(under, top - held + head - clear))))
    }

    /// Where the page goes from `past` for a screen reader that has come to what stands from `head` to `foot`:
    /// up until that is over `floor`, or back down until it is under `clear`.
    func brings(head: CGFloat, foot: CGFloat, floor: CGFloat, clear: CGFloat, from past: CGFloat) -> CGFloat {
        head < clear ? max(least, past + head - clear) : shows(foot: foot, floor: floor, from: past)
    }

    /// Where a page standing at `past` stands once its measures change from `was`.
    func keeps(_ past: CGFloat, was: EndgameTail) -> CGFloat {
        // On a tall page a finger may have left it short of home.
        let isShort = was.least < was.home && past < was.home - 0.5
        return past <= was.home + 0.5 && !isShort ? home : min(most, max(least, past))
    }
}

/// What a screen reader comes to from Finished board on.
enum TailFocus: Hashable {
    case finished
    case word(PersonalityTarget.Kind)
    /// What one of the rows after that asks or says, and each thing to press in either.
    case question(FinishPlace)
    case next(FinishNext.Press)
}

extension View {
    /// Tells `focus` when a screen reader is here, where anybody asks.
    @ViewBuilder
    func tailFocus(_ focus: AccessibilityFocusState<TailFocus?>.Binding?, at place: TailFocus) -> some View {
        if let focus { accessibilityFocused(focus, equals: place) } else { self }
    }
}
