// A back baked: for each point of it which way it faces, how high it stands, how open it lies to the sky, its colour,
// and how it takes the light. Two pictures, a byte to a channel, that one small shader lights as the puzzle is turned.
// Plain arithmetic and no drawing kit, so that it is the picture the web makes (vectors/long-player/baked.json;
// design/crews/LONG-PLAYER.md). Pure, and never for the main thread. The twin of packages/long-player/src/bake.ts.

import Foundation

/// Words drawn in the phone's own face: how much of each point of a box is ink, 0 to 255.
public struct OwnFace: Sendable {
    public let words: String
    public let high: Double
    /// Points to a length, and the box in points.
    public let k: Double
    public let wide: Int
    public let tall: Int
    /// Where the words start and stand in it, in points.
    public let x: Double
    public let y: Double
    /// How wide the words are, as a length.
    public let width: Double
    public let ink: [UInt8]

    public init(
        words: String, high: Double, k: Double, wide: Int, tall: Int, x: Double, y: Double, width: Double, ink: [UInt8]
    ) {
        (self.words, self.high, self.k, self.wide, self.tall) = (words, high, k, wide, tall)
        (self.x, self.y, self.width, self.ink) = (x, y, width, ink)
    }
}
public struct Baked: Sendable {
    public struct Pin: Equatable, Sendable {
        public let x: Double
        public let y: Double
        public let r: Double
    }
    public let wide: Int
    public let tall: Int
    /// Facing right, facing up, how high, how open.
    public let shape: [UInt8]
    /// Red, green, blue, sheen.
    public let coat: [UInt8]
    /// The brass pin, from the middle and as shares of the longer side. Nil for none.
    public let pin: Pin?
}

extension LongPlayer {
    public static func bake(_ plan: Plan, dark: Bool, faces: [OwnFace] = [], points: Int? = nil) -> Baked {
        Bed(plan, dark, points ?? numbers.points).bake(faces)
    }
}

@inline(__always) private func clamp(_ v: Double, _ a: Double = 0, _ b: Double = 1) -> Double {
    v < a ? a : v > b ? b : v
}
@inline(__always) private func smooth(_ a: Double, _ b: Double, _ v: Double) -> Double {
    let t = clamp((v - a) / (b - a))
    return t * t * (3 - 2 * t)
}
/// The section of a round-nosed cutter, `e` in from its edge: steep at the lips and level along the bottom.
@inline(__always) private func rounded(_ e: Double, _ half: Double) -> Double {
    let t = 1 - min(1, e / half)
    return (1 - t * t).squareRoot()
}
/// Many times quicker than `hypot`, which guards against numbers far larger than these.
@inline(__always) private func length(_ x: Double, _ y: Double) -> Double { (x * x + y * y).squareRoot() }

private let turn = Double.pi * 2
private let far: Float = 1e9

private final class Bed {
    private let plan: Plan
    private let dark: Bool
    private let points: Int
    private let w: Int
    private let h: Int
    /// Points to a length as the plan has it.
    private let k: Double
    /// How high each point stands, its colour and its sheen, and how near a cutter has come to it.
    private let high: UnsafeMutablePointer<Float>
    private let coat: UnsafeMutablePointer<SIMD4<Float>>
    private let near: UnsafeMutablePointer<Float>
    private let numbers = LongPlayer.numbers
    private let colours: Numbers.Colours

    init(_ plan: Plan, _ dark: Bool, _ points: Int) {
        (self.plan, self.dark, self.points) = (plan, dark, points)
        w = Int((plan.wide * Double(points) / 1000).rounded())
        h = Int((plan.tall * Double(points) / 1000).rounded())
        k = plan.scale * Double(points) / 1000
        colours = LongPlayer.numbers.colours(dark: dark)
        high = .allocate(capacity: w * h)
        coat = .allocate(capacity: w * h)
        near = .allocate(capacity: w * h)
        high.initialize(repeating: 0, count: w * h)
        coat.initialize(repeating: .zero, count: w * h)
        near.initialize(repeating: far, count: w * h)
    }
    deinit {
        high.deallocate()
        coat.deallocate()
        near.deallocate()
    }

    func bake(_ faces: [OwnFace]) -> Baked {
        let pin = record()
        let (drop, cutter) = (numbers.names.drop, numbers.cutter)
        let ink = paint(colours.ink, numbers.sheen.ink)
        for one in plan.drops {
            let colour = person(one.slot, numbers.sheen.drop)
            round(one.x, one.y, drop.r, colour) { -drop.deep * (1 - $0 * $0) }
        }
        for placed in plan.words {
            if placed.own {
                let face = faces.first { $0.words == placed.words && $0.high == placed.high }
                if let face { press(placed, face, ink) }
                continue
            }
            let strokes: [Stroke]
            switch placed.on {
            case .round(let on): strokes = cutRound(placed.words, high: placed.high, on)
            case .straight(let x, let y):
                strokes = cutWords(placed.words, high: placed.high).strokes.map { $0.map { Spot($0.x + x, $0.y + y) } }
            }
            cut(strokes, wide: placed.high * cutter.wide, deep: placed.high * cutter.deep, ink)
        }
        roll()
        let share = k / Double(points)
        return Baked(
            wide: w, tall: h, shape: shape(), coat: bytes(),
            pin: pin.map { Baked.Pin(x: $0.x * share, y: $0.y * share, r: numbers.pin.r * share) })
    }

    private func bytes() -> [UInt8] {
        [UInt8](unsafeUninitializedCapacity: w * h * 4) { out, count in
            for i in 0..<w * h {
                let v = coat[i] + 0.5
                for c in 0..<4 { out[i * 4 + c] = UInt8(v[c]) }
            }
            count = w * h * 4
        }
    }
    private func paint(_ tint: Tint, _ sheen: Double) -> SIMD4<Float> {
        SIMD4(Float(tint.red), Float(tint.green), Float(tint.blue), Float(sheen * 255))
    }
    private func person(_ slot: Int?, _ sheen: Double) -> SIMD4<Float> {
        let people = colours.people
        return paint(slot.flatMap { people.indices.contains($0) ? people[$0] : nil } ?? people[people.count - 1], sheen)
    }
    /// Something over a point, `share` of it.
    @inline(__always) private func lay(_ i: Int, _ share: Double, _ colour: SIMD4<Float>) {
        coat[i] += (colour - coat[i]) * Float(share)
    }
    @inline(__always) private func raise(_ i: Int, _ by: Double) { high[i] += Float(by) }

    // MARK: - The record

    /// The clay, and in it the disc with its line, its label and its pin, whose middle this gives.
    private func record() -> Spot? {
        let given = plan.winding
        let winding = Winding(half: given.half, rings: given.rings, placed: given.placed, unknown: given.unknown)
        let clay = paint(colours.clay, numbers.sheen.clay)
        for i in 0..<w * h { coat[i] = clay }
        let groove = Groove(winding, plan, numbers, empty: empty(), people: plan.pieces.map { person($0.slot, numbers.sheen.line) })
        for j in 0..<h {
            for i in 0..<w { press(i, j, winding, groove) }
        }
        guard let pin = winding.pin else { return nil }
        let brass = numbers.pin
        round(pin.x, pin.y, brass.r + brass.bed.wide, nil) { _ in -brass.bed.deep }
        round(pin.x, pin.y, brass.r, paint(colours.brass, numbers.sheen.line)) {
            brass.up + brass.r * brass.round * (1 - $0 * $0 * 0.96).squareRoot()
        }
        return pin
    }
    private func empty() -> SIMD4<Float> {
        let (disc, dark) = (colours.disc, numbers.line.empty.dark)
        return paint(Tint(red: disc.red * dark, green: disc.green * dark, blue: disc.blue * dark), numbers.sheen.empty)
    }

    /// What the line needs at each point, worked out once.
    private struct Groove {
        let pieces: [Piece]
        let pieceOf: [Int]
        let people: [SIMD4<Float>]
        let empty: SIMD4<Float>
        let placed: Int
        /// How long a square's piece is, and half as wide as the line and as an empty one.
        let long: Double
        let half: Double
        let thin: Double
        /// How far along the filled line ends, the empty one starts, and all of it ends.
        let filled: Double
        let hollow: Double
        let cut: Double

        init(_ winding: Winding, _ plan: Plan, _ numbers: Numbers, empty: SIMD4<Float>, people: [SIMD4<Float>]) {
            (placed, pieces, self.people, self.empty) = (plan.winding.placed, plan.pieces, people, empty)
            pieceOf = plan.pieces.enumerated().flatMap { i, piece in [Int](repeating: i, count: piece.to - piece.from) }
            long = numbers.line.long * winding.pitch
            half = winding.pitch * numbers.line.wide / 2
            thin = winding.pitch * numbers.line.empty.wide / 2
            filled = Double(placed) * long
            cut = Double(winding.n) * long
            let unknown = plan.winding.unknown
            hollow = unknown > 0 ? cut - Double(unknown) * long : .infinity
        }
    }

    @inline(__always) private func press(_ i: Int, _ j: Int, _ winding: Winding, _ groove: Groove) {
        let at = j * w + i
        let (disc, label) = (numbers.disc, numbers.label)
        let x = (Double(i) + 0.5 - Double(w) / 2) / k
        let y = (Double(j) + 0.5 - Double(h) / 2) / k
        let d = length(x, y)
        let bed = clamp((winding.disc + disc.bed.wide - d) * k + 0.5)
        if bed == 0 { return }
        raise(at, -disc.bed.deep * bed)
        let on = clamp((winding.disc - d) * k + 0.5)
        if on == 0 { return }
        raise(at, on * (disc.up - disc.edge.down * smooth(disc.edge.from, 1, d / winding.disc)))
        lay(at, on, paint(colours.disc, numbers.sheen.disc))
        let inside = clamp((winding.label - d) * k + 0.5)
        if inside > 0 {
            raise(at, label.up * inside)
            lay(at, inside, paint(colours.label, numbers.sheen.label))
            let gone = clamp((label.hole.r - d) * k + 0.5)
            raise(at, -label.hole.deep * gone)
            lay(at, gone, paint(colours.disc, numbers.sheen.label))
            return
        }
        // Which turn of the line is nearest, how far along that this is, and how far off its middle.
        var angle = atan2(x, -y)
        if angle < 0 { angle += turn }
        let nearest = ((winding.outer - d) / winding.pitch - angle / turn + 0.5).rounded(.down)
        if nearest < 0 { return }
        let a = angle + nearest * turn
        let off = abs(d - (winding.outer - winding.pitch * a / turn))
        if off > groove.half + 1 / k { return }
        let along = winding.outer * a - winding.pitch * a * a / (2 * turn)
        let line = numbers.line
        if along < groove.filled {
            let index = groove.pieceOf[min(groove.placed - 1, Int(along / groove.long))]
            let piece = groove.pieces[index]
            let (start, end) = (along - Double(piece.from) * groove.long, Double(piece.to) * groove.long - along)
            let e = within(start, end, off, groove.half)
            let share = clamp(e * k + 0.5)
            if share == 0 { return }
            raise(at, -line.deep * rounded(max(0, e), groove.half))
            lay(at, share, groove.people[index])
        } else if along >= groove.hollow, along < groove.cut {
            let e = within(along - groove.hollow, groove.cut - along, off, groove.thin)
            raise(at, -line.empty.deep * rounded(max(0, e), groove.thin))
            lay(at, clamp(e * k + 0.5), groove.empty)
        }
    }
    /// How far inside a piece of the line a point is: from its two ends, and off its middle.
    @inline(__always) private func within(_ start: Double, _ end: Double, _ off: Double, _ half: Double) -> Double {
        let corner = half * 2 * numbers.line.corner
        let side = min(start, end) - numbers.line.gap / 2
        let (p, q) = (corner - side, corner - (half - off))
        return p > 0 && q > 0 ? corner - length(p, q) : min(side, half - off)
    }

    // MARK: - What is on it

    /// A round thing. `stands` gives its height from its middle, 0, to its edge, 1.
    private func round(
        _ x: Double, _ y: Double, _ r: Double, _ colour: SIMD4<Float>?, stands: (Double) -> Double
    ) {
        box(x - r - 2, y - r - 2, x + r + 2, y + r + 2) { at, px, py in
            let d = length(px - x, py - y)
            let on = clamp((r - d) * k + 0.5)
            if on == 0 { return }
            raise(at, stands(min(1, d / r)) * on)
            if let colour { lay(at, on, colour) }
        }
    }
    @inline(__always) private func box(
        _ x0: Double, _ y0: Double, _ x1: Double, _ y1: Double, _ run: (Int, Double, Double) -> Void
    ) {
        let (halfW, halfH) = (Double(w) / 2, Double(h) / 2)
        let a = max(0, Int((x0 * k + halfW).rounded(.down)))
        let b = max(0, Int((y0 * k + halfH).rounded(.down)))
        let c = min(w, Int((x1 * k + halfW).rounded(.up)))
        let d = min(h, Int((y1 * k + halfH).rounded(.up)))
        guard a < c, b < d else { return }
        for j in b..<d {
            for i in a..<c { run(j * w + i, (Double(i) + 0.5 - halfW) / k, (Double(j) + 0.5 - halfH) / k) }
        }
    }

    /// The cutter goes along these, once: where two cross it is no deeper.
    private func cut(_ strokes: [Stroke], wide: Double, deep: Double, _ ink: SIMD4<Float>) {
        let half = wide / 2
        let reach = half + 1 / k
        var touched: [Int] = []
        for stroke in strokes {
            for (from, to) in zip(stroke, stroke.dropFirst()) {
                let (bx, by) = (to.x - from.x, to.y - from.y)
                let long = bx * bx + by * by
                let (left, right) = (min(from.x, to.x) - reach, max(from.x, to.x) + reach)
                let (top, foot) = (min(from.y, to.y) - reach, max(from.y, to.y) + reach)
                box(left, top, right, foot) { at, x, y in
                    let (px, py) = (x - from.x, y - from.y)
                    let t = long == 0 ? 0 : clamp((px * bx + py * by) / long)
                    let d = length(px - bx * t, py - by * t)
                    if d >= reach || Float(d) >= near[at] { return }
                    if near[at] == far { touched.append(at) }
                    near[at] = Float(d)
                }
            }
        }
        for at in touched {
            let e = half - Double(near[at])
            near[at] = far
            if e > 0 { raise(at, -deep * rounded(e, half)) }
            lay(at, clamp(e * k + 0.5), ink)
        }
    }

    /// Words in the phone's own face, cut as deep.
    private func press(_ placed: PlacedWords, _ face: OwnFace, _ ink: SIMD4<Float>) {
        let high = placed.high
        let deep = high * numbers.cutter.deep
        /// How much ink there is, so far from the words' start and foot.
        func there(_ x: Double, _ y: Double) -> Double {
            let i = Int((x * face.k + face.x).rounded(.down))
            let j = Int((y * face.k + face.y).rounded(.down))
            guard i >= 0, j >= 0, i < face.wide, j < face.tall else { return 0 }
            return Double(face.ink[j * face.wide + i]) / 255
        }
        func put(_ i: Int, _ there: Double) {
            if there == 0 { return }
            raise(i, -deep * there)
            lay(i, smooth(0.25, 0.75, there), ink)
        }
        let (over, under) = (high * 1.4, high * 0.5)
        switch placed.on {
        case .straight(let x, let y):
            box(x - 4, y - over, x + face.width + 4, y + under) { i, px, py in put(i, there(px - x, py - y)) }
        case .round(let on):
            let along = measuredOn(on, high: high)
            let middle = on.at * .pi / 180
            let way: Double = on.foot ? -1 : 1
            let reach = on.r + over
            box(-reach, -reach, reach, reach) { i, px, py in
                let up = (length(px, py) - on.r) * way
                if up > over || up < -under { return }
                var by = atan2(py, px) - middle
                by -= (by / turn).rounded() * turn
                put(i, there(by * along * way + face.width / 2, -up))
            }
        }
    }

    /// The rolled edge every slab has. Its corners are cut by whoever draws it.
    private func roll() {
        let (corner, roll) = (numbers.slab.corner, numbers.slab.roll)
        let k = Double(points) / 1000
        let near = Int(((corner + roll.over) * k).rounded(.up))
        let (halfW, halfH) = (Double(w) / 2, Double(h) / 2)
        for j in 0..<h {
            var i = 0
            while i < w {
                if i == near, j > near, j < h - near { i = w - near }
                let x = abs(Double(i) + 0.5 - halfW) / k - halfW / k + corner
                let y = abs(Double(j) + 0.5 - halfH) / k - halfH / k + corner
                let out = length(max(x, 0), max(y, 0)) + min(max(x, y), 0)
                let d = corner - out
                if d < roll.over { raise(j * w + i, -roll.down * (1 - rounded(max(0, d), roll.over))) }
                i += 1
            }
        }
    }

    // MARK: - Two pictures of it

    private func shape() -> [UInt8] {
        let (held, k) = (numbers.baked, Double(points) / 1000)
        let about = blurred(high, w, h, Int((held.open.blur * k).rounded()))
        defer { about.deallocate() }
        let (high, open) = (high, held.open)
        return [UInt8](unsafeUninitializedCapacity: w * h * 4) { out, count in
            for j in 0..<h {
                for i in 0..<w {
                    let at = j * w + i
                    let (l, r) = (i > 0 ? at - 1 : at, i < w - 1 ? at + 1 : at)
                    let (u, d) = (j > 0 ? at - w : at, j < h - 1 ? at + w : at)
                    let right = Double(high[l] - high[r]) * k / Double(max(1, r - l))
                    let up = Double(high[d] - high[u]) * k * Double(w) / Double(max(1, d - u))
                    let n = held.facing / (right * right + up * up + 1).squareRoot()
                    let sky = clamp(1 - Double(about[at] - high[at]) / open.over, open.least, open.most)
                    let stands = clamp((Double(high[at]) + held.high.under) * held.high.times, 0, 255)
                    out[at * 4] = UInt8((right * n + 128.5).rounded(.down))
                    out[at * 4 + 1] = UInt8((up * n + 128.5).rounded(.down))
                    out[at * 4 + 2] = UInt8((stands + 0.5).rounded(.down))
                    out[at * 4 + 3] = UInt8((sky * open.times + 0.5).rounded(.down))
                }
            }
            count = w * h * 4
        }
    }
}

/// Three passes of a box, which are near enough to a gaussian. Whoever asks lets go of it.
private func blurred(_ from: UnsafePointer<Float>, _ w: Int, _ h: Int, _ r: Int) -> UnsafeMutablePointer<Float> {
    var a = UnsafeMutablePointer<Float>.allocate(capacity: w * h)
    var b = UnsafeMutablePointer<Float>.allocate(capacity: w * h)
    let sums = UnsafeMutablePointer<Float>.allocate(capacity: w)
    defer {
        b.deallocate()
        sums.deallocate()
    }
    a.initialize(from: from, count: w * h)
    b.initialize(repeating: 0, count: w * h)
    let share = 1 / Float(2 * r + 1)
    for _ in 0..<3 {
        for j in 0..<h {
            let (first, last) = (j * w, j * w + w - 1)
            var sum = a[first] * Float(r + 1)
            for p in 0..<r { sum += a[min(last, first + p + 1)] }
            for at in first...last {
                b[at] = sum * share
                sum += a[min(last, at + r + 1)] - a[max(first, at - r)]
            }
        }
        swap(&a, &b)
        // Down, a row at a time, so that memory is read in order.
        sums.initialize(repeating: 0, count: w)
        for q in -r...r {
            let row = min(max(q, 0), h - 1) * w
            for i in 0..<w { sums[i] += a[row + i] }
        }
        for j in 0..<h {
            let (add, off) = (min(h - 1, j + r + 1) * w, max(0, j - r) * w)
            for i in 0..<w {
                b[j * w + i] = sums[i] * share
                sums[i] += a[add + i] - a[off + i]
            }
        }
        swap(&a, &b)
    }
    return a
}
