// The disc and the one line that winds into it (vectors/long-player/winding.json): an even length of it for each
// square, so that a mini has one turn of it and a Sunday many. Pure. The twin of packages/long-player/src/winding.ts.

import Foundation

struct Winding {
    /// Its radius.
    let disc: Double
    /// How far out the line starts.
    let outer: Double
    /// From one turn to the next.
    let pitch: Double
    /// How many squares long it is, and with it the room the pin has.
    let n: Int
    /// The label's radius.
    let label: Double
    /// The brass pin's middle, from the disc's. Nil where nothing is in the order.
    let pin: Spot?

    init(half: Double, rings: Int, placed: Int, unknown: Int) {
        let all = LongPlayer.numbers
        let (line, paper, brass) = (all.line, all.label, all.pin)
        let disc = half - all.names.edge - Double(rings - 1) * all.names.lines - all.disc.under
        let least = min(paper.r, paper.share * disc)
        let outer = disc - line.edge
        let inner = least + line.inner
        let n = placed + (placed > 0 && unknown > 0 ? 1 : 0) + unknown
        let room = Double.pi * (outer * outer - inner * inner)
        let pitch = min(line.most, (room / (line.long * Double(max(1, n)))).squareRoot())
        let ends = Self.out(Self.end(n, outer, pitch), outer, pitch)
        (self.disc, self.outer, self.pitch, self.n) = (disc, outer, pitch, n)
        label = max(least, min(paper.single * disc, ends - pitch / 2 - paper.apart))
        guard placed > 0 else {
            pin = nil
            return
        }
        let last = Self.end(placed, outer, pitch)
        let turn = last + (brass.r + brass.apart) / Self.out(last, outer, pitch)
        let far = Self.out(turn, outer, pitch)
        pin = Spot(sin(turn) * far, -cos(turn) * far)
    }

    /// Where the end of a piece is, in radians from the top.
    func end(_ piece: Int) -> Double { Self.end(piece, outer, pitch) }
    /// How far out the line is after such a turn.
    func out(_ turn: Double) -> Double { Self.out(turn, outer, pitch) }

    private static func out(_ turn: Double, _ outer: Double, _ pitch: Double) -> Double {
        outer - pitch * turn / (2 * .pi)
    }
    private static func end(_ piece: Int, _ outer: Double, _ pitch: Double) -> Double {
        let long = Double(piece) * LongPlayer.numbers.line.long * pitch
        let inward = outer * outer - pitch * long / .pi
        return (outer - max(0, inward).squareRoot()) * 2 * .pi / pitch
    }
}
