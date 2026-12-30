// The rink's wall as it shows itself: wherever a flicked glass meets the edge a piece of it is up, and longer each time,
// until it is whole. It stands round all of the floor that is in view, where the rink's own will be on the screen.
// Pure.

import Foundation
import simd

public struct HockeyFence: Sendable {
    /// Cells round it, each with a height of its own.
    public static let cells = 160
    /// How much of the way round each bounce raises, so that the last always closes it wherever they were. A throw meets
    /// the edge once or twice, so this many are four or five throws, a dozen seconds; and three are not enough to be
    /// more than an accident.
    private static let pieces = HockeyNumbers.own.door.pieces
    static let bounces = pieces.count
    /// Seconds it is left alone, whole, before it goes down.
    static let waits = HockeyNumbers.own.door.stands

    let middle: SIMD2<Float>
    /// Half its sides inside, in places.
    public let half: SIMD2<Float>
    /// Half the sides of the rink it is a likeness of, in that one's points.
    private let like: SIMD2<Float>
    private(set) var count = 0
    /// How high each cell is, 0 to 1, and is to be, and how long it waits before that.
    private(set) var heights = [Float](repeating: 0, count: cells)
    private var to = [Float](repeating: 0, count: cells)
    private var after = [Float](repeating: 0, count: cells)
    private(set) var isSinking = false
    private var last: Float = 0
    /// When the glass came to rest with it standing.
    var restsSince: Double?
    /// A piece is up already for a glass on its way.
    var isExpecting = false
    var isAnswered = false

    init(middle: SIMD2<Float>, half: SIMD2<Float>, rink: HockeyRink) {
        (self.middle, self.half) = (middle, half)
        like = SIMD2(Float(rink.halfWidth), Float(rink.halfLength))
    }

    var isWhole: Bool { !isSinking && !to.contains(0) }
    /// How much of the way round is up, or on its way there.
    var share: Float { to.reduce(0, +) / Float(Self.cells) }
    /// Seconds it stands once the glass is still: longer the more there is of it.
    var holds: Float { isWhole ? Self.waits : min(3.5, 1 + 0.4 * Float(count)) }

    /// How far round a rink a point of its wall is, 0 to 1, from the near end's left corner. `half` is half its sides.
    public static func around(_ p: SIMD2<Float>, half: SIMD2<Float>) -> Float {
        let q = p / half
        let most = max(abs(q.x), abs(q.y), 1e-5)
        let on = q / most
        let all = 4 * (half.x + half.y)
        if on.y >= 1 - 1e-5 { return (on.x + 1) * half.x / all }
        if on.x >= 1 - 1e-5 { return (2 * half.x + (1 - on.y) * half.y) / all }
        if on.y <= -1 + 1e-5 { return (2 * half.x + 2 * half.y + (1 - on.x) * half.x) / all }
        return min(1 - 1e-6, (4 * half.x + 2 * half.y + (on.y + 1) * half.y) / all)
    }
    private func around(_ p: SIMD2<Float>) -> Float { Self.around((p - middle) / half * like, half: like) }

    private mutating func lift(_ piece: Float, at place: Float) {
        for index in to.indices {
            let far = abs(remainder(Float(index) / Float(Self.cells) - place, 1))
            guard far <= piece / 2 + 1e-4 || piece >= 1, to[index] == 0 else { continue }
            // It comes up from where the glass is, outward.
            (to[index], after[index]) = (1, far * 1.1)
        }
        (last, isSinking) = (place, false)
    }
    /// The glass is about to meet the edge here.
    mutating func expect(at p: SIMD2<Float>) {
        guard !isExpecting else { return }
        isExpecting = true
        lift(Self.pieces[0], at: around(p))
    }
    /// It has met it.
    mutating func raise(at p: SIMD2<Float>) {
        lift(Self.pieces[min(count, Self.pieces.count - 1)], at: around(p))
        count += 1
        (isExpecting, restsSince) = (false, nil)
    }
    mutating func sink() {
        isSinking = true
        for index in to.indices {
            to[index] = 0
            after[index] = (0.5 - abs(remainder(Float(index) / Float(Self.cells) - last, 1))) * 0.5
        }
    }
    var isDown: Bool { isSinking && !heights.contains { $0 > 0.004 } }

    /// Whether any of it still moves.
    mutating func step(_ dt: Float) -> Bool {
        var isBusy = false
        for index in heights.indices where heights[index] != to[index] {
            isBusy = true
            after[index] -= dt
            guard after[index] <= 0 else { continue }
            heights[index] = to[index] > 0
                ? (heights[index] > 0.995 ? 1 : ease(heights[index], to: 1, rate: 24, dt)) : max(0, heights[index] - dt / 0.5)
        }
        return isBusy
    }

    /// The same with its ends let down to the ground, as it is drawn.
    var profile: [Float] {
        let n = Self.cells
        return (0..<n).map { i in
            let sum = (-3...3).reduce(Float(0)) { $0 + heights[(i + $1 + n) % n] }
            let k = sum / 7
            return k * k * (3 - 2 * k)
        }
    }
}

/// The edge as a flicked glass finds it: a rounded box, and how far outside it a point is.
struct HockeyEdge: Sendable {
    let middle: SIMD2<Float>
    let half: SIMD2<Float>
    let corner: Float

    func outside(_ p: SIMD2<Float>, by radius: Float) -> (far: Float, way: SIMD2<Float>) {
        let half = simd_max(half - radius, SIMD2(repeating: 0.05))
        let r = min(max(corner - radius, 0.02), half.min())
        let d = p - middle
        let side = SIMD2<Float>(d.x < 0 ? -1 : 1, d.y < 0 ? -1 : 1)
        let q = simd_abs(d) - (half - r)
        if q.x > 0, q.y > 0 {
            let far = max(simd_length(q), 1e-6)
            return (far - r, side * q / far)
        }
        return q.x > q.y ? (q.x - r, SIMD2(side.x, 0)) : (q.y - r, SIMD2(0, side.y))
    }
}
