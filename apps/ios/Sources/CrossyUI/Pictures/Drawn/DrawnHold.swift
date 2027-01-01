// How much of a drawing each open square holds back, so that its letter can be read at every moment (PROTOCOL.md
// section 12, "Letters win"). A picture gets one veil for the whole grid, since a photograph in patches looks broken. A
// drawing is flat colors with edges, and most of it is fine as it is: so each square is measured by itself, on a small
// copy of the board, and only the ones that need it hold anything back. The twin of apps/web/src/art/drawn/hold.ts.
//
// While a strip plays, something may cross a square in a tenth of a second. So the strip is measured before it plays,
// and a square begins to hold back before anything reaches it, slowly enough not to be seen, and lets go as slowly.

import CoreGraphics
import CrossyBoards
import CrossyDesign
import CrossyProtocol

/// What a square needs for one color under its letter, 0 to 1. Near colors are one, so that each is worked out once.
final class DrawnNeed {
    enum What {
        /// As much as the letter needs to be read.
        case letter
        /// And until what shows is a tint: a colored square is somebody while people solve (`quiet`).
        case solving
    }

    /// The farthest a color on an open square may be from the plain square while people solve, in OKLab, where two
    /// pairs of colors as far apart look as different. The black squares say nothing and are the maker's, as strong as
    /// they like, and after the last letter so is the whole board.
    static let quiet = 0.04

    private let what: What
    private let square: RGBColor
    private let letter: RGBColor
    private var known = [Float](repeating: -1, count: 1 << 18)

    init(_ what: What, on ground: GridGround) {
        self.what = what
        (square, letter) = (ground.board.cell, ground.tokens.ink)
    }

    func of(_ red: UInt8, _ green: UInt8, _ blue: UInt8) -> Float {
        let key = Int(red >> 2) << 12 | Int(green >> 2) << 6 | Int(blue >> 2)
        if known[key] >= 0 { return known[key] }
        let found = Float(need(RGBColor(red: red, green: green, blue: blue)))
        known[key] = found
        return found
    }

    func of(_ color: RGBColor) -> Double { need(color) }

    private func need(_ under: RGBColor) -> Double {
        func least(from low: Double, _ holds: (RGBColor) -> Bool) -> Double {
            func does(_ veil: Double) -> Bool { holds(under.mixed(toward: square, amount: veil)) }
            if does(low) { return low }
            var (low, high) = (low, 1.0)
            for _ in 0..<7 {
                let middle = (low + high) / 2
                if does(middle) { high = middle } else { low = middle }
            }
            return high
        }
        let reads = least(from: 0) { $0.contrast(with: letter) >= PictureVeil.letterFloor }
        guard what == .solving else { return reads }
        return least(from: reads) { Self.apart($0, square) <= Self.quiet }
    }

    static func apart(_ a: RGBColor, _ b: RGBColor) -> Double {
        let (a, b) = (lab(a), lab(b))
        return ((a.0 - b.0) * (a.0 - b.0) + (a.1 - b.1) * (a.1 - b.1) + (a.2 - b.2) * (a.2 - b.2)).squareRoot()
    }
    private static func lab(_ color: RGBColor) -> (Double, Double, Double) {
        func linear(_ s: Double) -> Double { s <= 0.04045 ? s / 12.92 : pow((s + 0.055) / 1.055, 2.4) }
        let (r, g, b) = (linear(color.unitRed), linear(color.unitGreen), linear(color.unitBlue))
        let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return (
            0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
        )
    }
}

/// What each square of a board needs at a moment, from the points of a small copy of it.
final class DrawnMeasure {
    /// Points measured across a square. The ones at its edge are left out: they hold its line.
    private static let points = 8

    private let painter: DrawnPainter
    private let ground: GridGround
    private let need: DrawnNeed
    private let canvas: CGContext?

    init(_ painter: DrawnPainter, on ground: GridGround, _ what: DrawnNeed.What) {
        self.painter = DrawnPainter(squares: painter.squares, things: painter.things.filter(\.comesUnder))
        self.ground = ground
        need = DrawnNeed(what, on: ground)
        canvas = DrawnCanvas.make(painter.squares.bounds, points: Self.points)
    }

    func at(_ moment: BoardMoment) -> [Float] {
        let puzzle = painter.squares.puzzle
        var needs = [Float](repeating: 0, count: puzzle.cellCount)
        guard painter.things.contains(where: { thing in moment.things.contains { $0.id == thing.id } }),
            moment.things.contains(where: { $0.frame.isOn(puzzle) })
        else { return needs }
        guard let canvas, let data = canvas.data else {
            // Enough over anything, by day and by night.
            return needs.map { _ in 1 }
        }
        painter.bare(canvas, moment, ground)
        let (side, line) = (Self.points, canvas.bytesPerRow)
        let pixels = data.assumingMemoryBound(to: UInt8.self)
        for cell in needs.indices where !puzzle.blocks.contains(cell) {
            let corner = cell / puzzle.cols * side * line + cell % puzzle.cols * side * 4
            // One point of a square may be worse than what it holds back for: a speck hides nothing.
            var (most, next): (Float, Float) = (0, 0)
            for y in 1..<(side - 1) {
                for x in 1..<(side - 1) {
                    let at = corner + y * line + x * 4
                    let much = need.of(pixels[at], pixels[at + 1], pixels[at + 2])
                    if much > most { (most, next) = (much, most) } else if much > next { next = much }
                }
            }
            needs[cell] = next
        }
        return needs
    }
}

/// What is held back at any moment of a strip, on one ground.
struct StripHold: Sendable {
    /// How often a strip is measured, in ms.
    private static let every = 100.0
    /// How long before and after it is needed a square holds back whole, and over how long it comes to that, in times
    /// measured.
    private static let whole = 3
    private static let eased = 2

    /// One for all of it, or one for each time measured.
    private let held: [[Float]]

    init(_ strip: BoardStrip, _ painter: DrawnPainter, on ground: GridGround) {
        let grid = painter.squares.grid
        let measure = DrawnMeasure(painter, on: ground, .letter)
        if let calm = Self.underneath(strip, painter, on: ground) {
            let first = strip.moment(at: 0, on: grid)
            let under = DrawnMeasure(
                DrawnPainter(squares: painter.squares, things: calm), on: ground, .letter)
            held = [zip(measure.at(first), under.at(first)).map { max($0, $1) }]
            return
        }
        let last = Int((strip.length / Self.every).rounded(.up))
        held = Self.smooth((0...last).map { measure.at(strip.moment(at: Double($0) * Self.every, on: grid)) })
    }

    func at(_ ms: Double) -> [Float] {
        guard held.count > 1 else { return held[0] }
        let along = min(Double(held.count - 1), max(0, ms / Self.every))
        let i = Int(along)
        let t = Float(along - Double(i))
        guard t > 0 else { return held[i] }
        return zip(held[i], held[i + 1]).map { $0 + ($1 - $0) * t }
    }

    /// The most of its neighbours, and then the middle of those: never less than it needs.
    private static func smooth(_ measured: [[Float]]) -> [[Float]] {
        func near(_ all: [[Float]], _ far: Int, _ join: (inout [Float], [Float]) -> Void) -> [[Float]] {
            all.indices.map { i in
                var of = all[i]
                for j in -far...far where j != 0 { join(&of, all[min(all.count - 1, max(0, i + j))]) }
                return of
            }
        }
        let most = near(measured, whole) { of, one in for cell in of.indices { of[cell] = max(of[cell], one[cell]) } }
        let sums = near(most, eased) { of, one in for cell in of.indices { of[cell] += one[cell] } }
        return sums.map { $0.map { $0 / Float(2 * eased + 1) } }
    }

    // MARK: - A calm strip

    /// Whether anything that will ever lie under a letter needs the letter's square to hold back, worked out from the
    /// strip alone: most strips move in colors that any letter can be read on. Those are measured once. These are the
    /// strip's things as they are under everything that moves or comes, or nil where something that does is in a color
    /// a letter cannot be read on. A color that is laid over a square for a while, in part or whole, never makes it
    /// worse than what is there without it or than the color itself.
    private static func underneath(
        _ strip: BoardStrip, _ painter: DrawnPainter, on ground: GridGround
    ) -> [DrawnThing]? {
        let need = DrawnNeed(.letter, on: ground)
        func isFine(_ colors: [String]) -> Bool {
            colors.allSatisfy { hex in
                let parts = channels(of: hex).map { UInt8($0) }
                return need.of(RGBColor(red: parts[0], green: parts[1], blue: parts[2])) == 0
            }
        }
        var found: [DrawnThing] = []
        for thing in painter.things where isEverUnder(thing, strip, painter.squares.puzzle) {
            let said = strip.boards.map { $0.things[thing.id] }
            // It comes, goes, or is different on a later board in some other way than along its own.
            let changes = said.dropFirst().contains { one in
                one.map { $0.shown != nil || $0.strength != nil || $0.colors != nil || $0.frame != nil } ?? false
            }
            guard case .drawing(let read) = thing.body else {
                if changes { return nil }
                found.append(thing)
                continue
            }
            if changes {
                guard isFine(said.flatMap { ground.colors($0?.colors) }) else { return nil }
                continue
            }
            let parts = parted(read.drawing.marks)
            let colors = ground.colors(said[0]?.colors)
            guard isFine(parts.inks.filter(colors.indices.contains).map { colors[$0] }) else { return nil }
            var still = thing
            still = DrawnThing(id: thing.id, body: .drawing(read.with(parts.still)), on: thing.on, over: thing.over)
            found.append(still)
        }
        return found
    }

    /// Comes under a letter, and is on the grid on some board of the strip or on its way from one to the next.
    private static func isEverUnder(_ thing: DrawnThing, _ strip: BoardStrip, _ puzzle: GridPuzzle) -> Bool {
        let frames = strip.boards.compactMap { $0.things[thing.id]?.frame?.rect }
        guard thing.comesUnder, let first = frames.first else { return false }
        let all = frames.reduce(first) { $0.union($1) }
        return all.intersects(DrawnSquares(puzzle).bounds)
    }

    /// A drawing's marks in two: the ones that never move, and the inks of the rest.
    private static func parted(_ marks: [BoardMark]) -> (still: [BoardMark], inks: [Int]) {
        marks.reduce(into: ([], [])) { found, mark in
            if mark.isMoving {
                found.1 += mark.inks
            } else if case .marks(let marks) = mark.ink {
                let within = parted(marks)
                found.1 += within.inks
                guard !within.still.isEmpty else { return }
                var one = mark
                one.ink = .marks(within.still)
                found.0.append(one)
            } else {
                found.0.append(mark)
            }
        }
    }
}
