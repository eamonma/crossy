// Story's gestures and the sheet's motion, as rules (owner's picks, 2026-12-13). A drag picks
// one axis. Sideways is a true pager: the neighbouring word's page follows the finger, and on
// release the word turns past half the width or on a flick, or the page springs back. Down from
// the page's top, or from the grabber strip at any scroll, is a pull that closes Story as a sheet
// closes: past a line, or where the finger's motion would carry it past, or on a flick, else
// back. Open and close ride one critically damped spring that takes the finger's speed. Pure:
// the drawing is EndgameStory.swift and EndgamePaper.swift.

import CoreGraphics
import Foundation
import SwiftUI

enum EndgameStoryDrag {
    enum Axis: Equatable { case across, down }

    /// Travel before a drag says which way it goes.
    static let slop: CGFloat = 10
    /// Sideways must lead by this much to be a turn, so a slanted pull still counts as down:
    /// anything within about 63 degrees of straight down (device review 2026-12-13; was 1.4).
    static let lean: CGFloat = 2

    /// The grabber: a full-width strip at the sheet's top, the whole pager line deep and never
    /// under 44 pt. A pull from it closes Story whatever the page's scroll; its chevrons and the
    /// close keep their taps.
    static let grabber: CGFloat = max(44, StoryMetrics.lineTop + StoryMetrics.line)

    static func axis(_ translation: CGSize) -> Axis? {
        let dx = abs(translation.width)
        let dy = abs(translation.height)
        guard max(dx, dy) >= slop else { return nil }
        return dx > dy * lean ? .across : .down
    }

    /// Whether a drag that started `y` points down the sheet started on the grabber.
    static func onGrabber(y: CGFloat) -> Bool { y >= 0 && y < grabber }

    /// A drag down is a pull from the grabber, or from the page's top. Anything else on that
    /// axis is the page's own scroll.
    static func pulls(axis: Axis, translation: CGSize, atTop: Bool, onGrabber: Bool = false) -> Bool {
        axis == .down && (atTop || onGrabber) && translation.height > 0
    }

    /// A drag that began as the page's scroll becomes the pull once the page reaches its top
    /// with the finger still going down (`moving`, its last step), from where the finger is.
    static func handsOff(axis: Axis, pulling: Bool, atTop: Bool, moving: CGFloat) -> Bool {
        axis == .down && !pulling && atTop && moving > 0
    }
}

enum EndgameStoryPaging {
    /// Let go past this share of the width and the word turns.
    static let share: CGFloat = 0.5
    /// A flick, in points a second, turns however short the swipe.
    static let flick: CGFloat = 400

    /// The word to turn to: 1 the next (a swipe left), -1 the previous, 0 none. `translation` is
    /// how far the page stands from its place, `velocity` the finger's speed along it.
    static func turn(translation: CGFloat, velocity: CGFloat, width: CGFloat) -> Int {
        if abs(velocity) >= flick {
            // A flick back toward where the page rests cancels the turn, however far it went.
            if translation != 0, (translation < 0) != (velocity < 0) { return 0 }
            return velocity < 0 ? 1 : -1
        }
        guard width > 0, abs(translation) > width * share else { return 0 }
        return translation < 0 ? 1 : -1
    }

    /// Where the page stands once a turn commits: the new word's page is where its neighbour stood
    /// under the finger, so nothing jumps.
    static func handoff(offset: CGFloat, turn: Int, width: CGFloat) -> CGFloat {
        offset + CGFloat(turn) * width
    }
}

/// The page on its way back to its place after a finger lets go: a critically damped spring that
/// carries the finger's speed and never passes its place. It can be read at any moment, so a
/// finger can catch the page anywhere on the way.
struct EndgameStorySettle: Equatable {
    /// The spring's response, in seconds.
    static let response = 0.34

    let from: CGFloat
    let velocity: CGFloat
    let at: TimeInterval

    init(from: CGFloat, velocity: CGFloat, at: TimeInterval) {
        self.from = from
        self.at = at
        // Toward its place, a speed past this would carry it beyond: the page lands instead.
        let most = Self.omega * abs(from)
        if from != 0, (velocity < 0) != (from < 0) {
            self.velocity = velocity < 0 ? max(velocity, -most) : min(velocity, most)
        } else {
            self.velocity = velocity
        }
    }

    private static var omega: CGFloat { CGFloat(2 * Double.pi / response) }

    func offset(at t: TimeInterval) -> CGFloat {
        let s = CGFloat(max(0, t - at))
        let w = Self.omega
        return (from + (velocity + w * from) * s) * CGFloat(exp(Double(-w * s)))
    }

    func done(at t: TimeInterval) -> Bool {
        abs(offset(at: t)) < 0.5 && t - at > 0.05
    }
}

enum EndgameStoryPull {
    /// A flick down, in points a second, closes from any distance (was 700).
    static let flick: CGFloat = 500
    /// How far the finger's motion carries a release, in seconds of its speed: UIKit's
    /// projection at a scroll view's fast deceleration rate, 0.99 a millisecond (r / (1 - r)
    /// milliseconds). UIKit places a sheet where that projection lands.
    static let projection: Double = 0.99 / (1 - 0.99) / 1000

    /// The page under the finger: one to one downward, never above its place.
    static func offset(_ dy: CGFloat) -> CGFloat { max(0, dy) }

    /// The line a pull closes Story past: a fifth of its height, at least a thumb's travel and
    /// never more than a short reach (was a quarter, 56 to 140 pt).
    static func distance(height: CGFloat) -> CGFloat {
        min(100, max(48, height * 0.2))
    }

    /// Closes past the line, or where the finger's motion would carry it past, or on a flick
    /// down; never when flung back up.
    static func closes(pull: CGFloat, velocity: CGFloat, height: CGFloat) -> Bool {
        guard pull > 0 else { return false }
        if velocity <= -flick { return false }
        if velocity >= flick { return true }
        return pull + velocity * CGFloat(projection) >= distance(height: height)
    }

    /// How far the pull has come toward closing, 0 to 1.
    static func progress(_ pull: CGFloat, height: CGFloat) -> Double {
        let d = distance(height: height)
        guard d > 0 else { return 0 }
        return Double(min(1, max(0, pull / d)))
    }
}

/// The sheet on its way, open or closed or back to its place: one critically damped spring, a
/// native sheet's, with no overshoot. It starts where the sheet stands at the speed it moves (a
/// finger's on release), so nothing jumps or starts over, and open and close are the same curve
/// mirrored. `offset` is down from the sheet's place: 0 open, `travel` (past the screen's bottom
/// edge) closed.
struct EndgameSheetSpring: Equatable {
    /// The spring's response, in seconds: there in about 0.35 s, settled by 0.45.
    static let response = 0.35

    /// The same spring for what SwiftUI lays out again, so that the two go together.
    static let layout = Animation.spring(response: response, dampingFraction: 1)

    let from: CGFloat
    let to: CGFloat
    /// Points a second, down positive, at `at`.
    let velocity: CGFloat
    let at: TimeInterval

    init(from: CGFloat, to: CGFloat, velocity: CGFloat, at: TimeInterval) {
        self.from = from
        self.to = to
        self.at = at
        // Toward its place, a speed past this would carry it beyond: the sheet lands instead.
        let d = from - to
        let most = Self.omega * abs(d)
        if d != 0, (velocity < 0) == (d > 0) {
            self.velocity = d > 0 ? max(velocity, -most) : min(velocity, most)
        } else {
            self.velocity = velocity
        }
    }

    private static var omega: CGFloat { CGFloat(2 * Double.pi / response) }

    func offset(at t: TimeInterval) -> CGFloat {
        let s = CGFloat(max(0, t - at))
        let w = Self.omega
        let d = from - to
        return to + (d + (velocity + w * d) * s) * CGFloat(exp(Double(-w * s)))
    }

    func velocity(at t: TimeInterval) -> CGFloat {
        let s = CGFloat(max(0, t - at))
        let w = Self.omega
        let d = from - to
        return (velocity - w * (velocity + w * d) * s) * CGFloat(exp(Double(-w * s)))
    }

    func done(at t: TimeInterval) -> Bool {
        abs(offset(at: t) - to) < 1 && abs(velocity(at: t)) < 30
    }

    /// How present the sheet is, 1 open and 0 gone: the log beneath fades back and the board's
    /// dimming lifts on this, so they run on the sheet's own timing.
    static func presence(offset: CGFloat, travel: CGFloat) -> Double {
        guard travel > 0 else { return offset > 0 ? 0 : 1 }
        return Double(1 - min(1, max(0, offset / travel)))
    }

    func presence(at t: TimeInterval, travel: CGFloat) -> Double {
        Self.presence(offset: offset(at: t), travel: travel)
    }
}
