// The crystal itself: a heavy piece of glass. It comes after a finger and goes on when it is let go. What it
// meets on the way is the world's (FloorWorld).

import Foundation
import simd

public struct FloorCrystal: Sendable {
    /// Its foot's middle, how fast that goes, in places, and how high it stands.
    public internal(set) var at = SIMD2<Float>(0, 0)
    public internal(set) var speed = SIMD2<Float>(0, 0)
    public internal(set) var high: Float = 0
    var highSpeed: Float = 0
    /// In its own place, or on its way down on to it.
    public internal(set) var isOnTable = true
    var isLanding = false
    /// Where the finger would have it, while one does.
    var hold: SIMD2<Float>?
    /// Where it goes by itself.
    var goal: SIMD2<Float>?
    /// How far it has drawn in to fit the table's seat, 0 to 1.
    var seated: Float = 1
    var seatedSpeed: Float = 0
    /// It has met the floor's edge under the finger, and says so once.
    var isAtEdge = false

    /// How it comes after the finger. Slower would leave it behind the hand, and quicker would weigh nothing.
    static let follows: (hz: Float, damp: Float) = (4.8, 0.88)
    /// What slows it: most of this share of its speed a second, and this much more, in points a second.
    static let drag: Float = 1.5
    static let grip: Float = 170
    /// Slower than this, in points a second, it settles on the puzzle it is on.
    static let settles: Float = 95
    /// No throw is faster.
    static let fastest: Float = 2600

    public init() {}

    /// Let go at so many points a second. Points, and not places, so that a throw feels the same however many
    /// puzzles are in view.
    public mutating func slide(speed points: SIMD2<Float>, scale: Float) {
        let fast = simd_length(points)
        speed = points * (min(1, Self.fastest / max(fast, 1)) / scale)
    }
    /// On over the floor by itself, slowing.
    public mutating func glide(_ dt: Float, scale: Float) {
        let fast = simd_length(speed)
        guard fast > 0 else { return }
        at += speed * dt
        speed *= max(0, fast * exp(-dt * Self.drag) - dt * Self.grip / scale) / fast
    }
}
