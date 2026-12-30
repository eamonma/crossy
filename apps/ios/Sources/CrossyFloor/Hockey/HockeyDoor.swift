// The way into air hockey (design/crews/AIR-HOCKEY.md). The floor makes the first move, in answer to a flick of the glass:
// a piece of the rink's wall meets it wherever it meets the edge, until the wall is whole, and an animal comes to the
// table with two mallets. What to do next is a thing in plain sight, a mallet to be taken. Pure.

import Foundation
import simd

public struct HockeyDoors: Sendable {
    /// Whether there is any air hockey here at all. Whoever turned it off has neither wall nor mallets.
    public internal(set) var isOn = false
    /// The mallets have come to this person's tables on this phone, and stay.
    public internal(set) var isOut = false
    public var seed: UInt32 = 1

    public init() {}

    /// Seconds, by a clock that somebody else keeps. Nothing is drawn while nothing moves, so frames cannot be counted.
    private(set) var clock = 0.0
    public mutating func elapse(to time: Double) { clock = max(clock, time) }
    mutating func elapse(_ dt: Float) { clock += Double(dt) }

    // MARK: - A flick, and not a drag

    /// A finger that brings the glass to a puzzle slows down there. One that flicks it leaves while it is still going:
    /// so fast, in points a second, and at no less than such a share of the fastest it went, told over so many seconds.
    private static let flick = HockeyNumbers.own.door.flick
    private var trail: [(at: SIMD2<Float>, when: Double)] = []
    private var fastest: Float = 0
    /// Whether the glass goes on by one now.
    private(set) var isFlicked = false
    /// Somebody has flicked it, and the mallets have still to come.
    var isInvited = false

    mutating func handComes() { (trail, fastest, isFlicked) = ([], 0, false) }
    /// The finger is here, in points.
    mutating func handGoes(to p: SIMD2<Float>) {
        trail.append((p, clock))
        while trail.count > 2, clock - trail[1].when >= Self.flick.over { trail.removeFirst() }
        guard let first = trail.first, clock - first.when >= Self.flick.over * 0.6 else { return }
        fastest = max(fastest, simd_distance(p, first.at) / Float(clock - first.when))
    }
    /// It lets go at so many points a second. Whether that was a flick.
    mutating func handLeaves(speed: Float) -> Bool {
        isFlicked = isOn && speed >= Self.flick.least && speed >= fastest * Self.flick.share
        return isFlicked
    }
}
