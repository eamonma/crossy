// Story's gestures, as rules (owner's picks, 2026-12-13). A drag picks one axis. Sideways is a
// true pager: the neighbouring word's page follows the finger, and on release the word turns past
// half the width or on a flick, or the page springs back. Down from the page's top is a pull that
// closes Story as a sheet closes: past a distance or on a flick, else back. Pure: the drawing is
// EndgameStory.swift.

import CoreGraphics
import Foundation

enum EndgameStoryDrag {
    enum Axis: Equatable { case across, down }

    /// Travel before a drag says which way it goes.
    static let slop: CGFloat = 10
    /// Sideways must lead by this much to be a turn: a slanted drag down stays the scroll's.
    static let lean: CGFloat = 1.4

    static func axis(_ translation: CGSize) -> Axis? {
        let dx = abs(translation.width)
        let dy = abs(translation.height)
        guard max(dx, dy) >= slop else { return nil }
        return dx > dy * lean ? .across : .down
    }

    /// A drag down the page is a pull only from the page's top, going down. Anything else on that
    /// axis is the page's own scroll.
    static func pulls(axis: Axis, translation: CGSize, atTop: Bool) -> Bool {
        axis == .down && atTop && translation.height > 0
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
    /// A flick down, in points a second, closes from any distance.
    static let flick: CGFloat = 700

    /// The page under the finger: one to one downward, never above its place.
    static func offset(_ dy: CGFloat) -> CGFloat { max(0, dy) }

    /// How far down closes Story: a quarter of its height, at least a thumb's travel and never
    /// more than a short reach.
    static func distance(height: CGFloat) -> CGFloat {
        min(140, max(56, height * 0.25), height * 0.4)
    }

    static func closes(pull: CGFloat, velocity: CGFloat, height: CGFloat) -> Bool {
        guard pull > 0 else { return false }
        if velocity <= -flick { return false }
        if velocity >= flick { return true }
        return pull >= distance(height: height)
    }

    /// How far the pull has come toward closing, 0 to 1.
    static func progress(_ pull: CGFloat, height: CGFloat) -> Double {
        let d = distance(height: height)
        guard d > 0 else { return 0 }
        return Double(min(1, max(0, pull / d)))
    }
}
