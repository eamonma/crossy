// The timeline past its last row. Under Finished board come what everyone was like and the next puzzle,
// on the same page and under the same finger, so the page can be drawn further up than the log goes. The
// log's own place, and the board read off it, stop at the last row: past it the board is finished.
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

    /// Nothing under Finished board: it stands on the line, as every other row does.
    static let none = EndgameTail(home: 0, most: 0)

    /// The space under Finished board before the words begin.
    static let notch: CGFloat = 10
    /// What the end of the page keeps clear of the bar.
    static let air: CGFloat = 10

    private init(home: CGFloat, most: CGFloat) {
        self.home = home
        self.most = most
    }

    /// `line` is where a row at rest is read, `clear` what the running line holds at the top of the page,
    /// `row` a row's height, `hang` and `end` where Finished board meets the line and how tall it is,
    /// `tail` the height of what follows it, and `floor` the lowest the end of the page may rest.
    init(
        line: CGFloat, clear: CGFloat, row: CGFloat, hang: CGFloat, end: CGFloat, tail: CGFloat, floor: CGFloat
    ) {
        guard tail > 0 else {
            self = .none
            return
        }
        // Never lower than the line: a short page keeps what it can of the row before.
        home = max(0, line - (clear + row + hang))
        most = max(home, line - hang + end + tail - floor)
    }

    // MARK: - Under a finger

    struct Drag: Equatable {
        /// How far the page is drawn up past the last row.
        let past: CGFloat
        /// How far the log has gone back from its last row, 0 or less.
        let log: CGFloat
    }

    /// A finger that has travelled `dy` since it landed with the page at `from`: past the last row the
    /// page alone, and from there up the log.
    func drag(from: CGFloat, by dy: CGFloat) -> Drag {
        let at = from - dy
        guard at > 0 else { return Drag(past: 0, log: at) }
        return Drag(past: CGFloat(EndgamePlayer.rubberBand(Double(at), lo: 0, hi: Double(most))), log: 0)
    }

    enum Landing: Equatable {
        case past(CGFloat)
        /// Back in the log, this far from its last row.
        case log(CGFloat)
    }

    /// Where the page settles, let go with its momentum taking it to `at`.
    func lets(goAt at: CGFloat) -> Landing {
        at < 0 ? .log(at) : .past(min(most, max(home, at)))
    }

    /// Where the page goes from `past` to bring what a press put up into sight: far enough for its foot at
    /// `foot` to come up to `floor`, and where there is a `head` to keep, no further than leaves that under
    /// `clear`.
    func shows(foot: CGFloat, floor: CGFloat, head: CGFloat? = nil, clear: CGFloat = 0, from past: CGFloat) -> CGFloat {
        min(most, past + max(0, min(foot - floor, head.map { $0 - clear } ?? .infinity)))
    }

    /// Where a page standing at `past` stands once its measures change from `was`.
    func keeps(_ past: CGFloat, was: EndgameTail) -> CGFloat {
        past <= was.home + 0.5 ? home : min(most, max(home, past))
    }
}

/// How far the page is drawn up now: at rest, or on its way from wherever it stood.
struct EndgameTailGlide: Equatable {
    private var from: CGFloat = 0
    private(set) var to: CGFloat = 0
    private var began: TimeInterval = 0
    private var seconds: TimeInterval = 0

    func at(_ t: TimeInterval) -> CGFloat {
        guard seconds > 0 else { return to }
        let x = (t - began) / seconds
        return x >= 1 ? to : from + (to - from) * CGFloat(EndgamePaperPage.easeOut(x))
    }

    mutating func go(to next: CGFloat, at t: TimeInterval, over duration: TimeInterval) {
        guard next != to || seconds > 0 else { return }
        from = at(t)
        to = next
        began = t
        seconds = duration
    }

    /// At a place, at once: under a finger, or before the page has been seen.
    mutating func hold(at place: CGFloat) {
        self = EndgameTailGlide()
        to = place
    }
}
