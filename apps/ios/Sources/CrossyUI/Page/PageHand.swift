// What a hand adds to the page where there is no pen to add it with: a friend's ring, a line through a full clue, a marker
// over the clue you are on. Each is a little different, and the same one is always the same. What somebody really draws is
// never touched. Pure.

import CoreGraphics
import CrossyPen
import Foundation

struct PageHand: Sendable {
    private var state: UInt64

    /// The same words make the same hand.
    init(_ words: String) {
        state = words.utf8.reduce(14_695_981_039_346_656_037) { ($0 ^ UInt64($1)) &* 1_099_511_628_211 }
    }

    private mutating func next() -> CGFloat {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return CGFloat((z ^ (z >> 31)) >> 11) / CGFloat(UInt64(1) << 53)
    }
    private mutating func about(_ size: CGFloat) -> CGFloat { (next() * 2 - 1) * size }
    private mutating func between(_ a: CGFloat, _ b: CGFloat) -> CGFloat { a + (b - a) * next() }

    /// Round some words, from the top left and not quite back to where it began: short of it, or past it. It is a hand's
    /// idea of a ring, flatter at the top than the foot and never an oval.
    mutating func ring(_ words: CGRect) -> PenStroke {
        let box = words.insetBy(dx: -between(8, 13), dy: -between(2.5, 5))
        let (from, turn) = (between(-2.7, -2.2), 2 * .pi * between(0.94, 1.1))
        let (a, b, c) = (about(3), about(3), about(3))
        let (drift, corner) = (between(-0.05, 0.09), between(2.3, 3.1))
        let slant = between(0, 0.12)
        let count = 64
        return PenStroke(
            began: 0,
            points: (0...count).map { at in
                let part = CGFloat(at) / CGFloat(count)
                let angle = from + turn * part
                // Fuller than an oval towards the corners, and the line wanders in and out.
                let (x, y) = (cos(angle), sin(angle))
                let full = pow(pow(abs(x), corner) + pow(abs(y), corner), -1 / corner)
                let wander = 1 + 0.03 * sin(angle * 2 + a) + 0.022 * sin(angle * 3 + b) + drift * (part - 0.5)
                let high = 1 + 0.07 * sin(angle + c)
                return PenPoint(
                    x: Double(box.midX + x * full * wander * box.width / 2 - y * full * box.height / 2 * slant),
                    y: Double(box.midY + y * full * wander * high * box.height / 2),
                    // Slower round the ends.
                    time: Double(part) * 0.85 + 0.04 * sin(Double(angle) * 2), force: 0.75 + 0.3 * Double(abs(y)))
            })
    }

    /// Through the middle of one line of words, in one go.
    mutating func strike(_ line: CGRect) -> PenStroke {
        let (x0, x1) = (line.minX - between(1, 5), line.maxX + between(2, 9))
        let y = line.midY + about(1) + line.height * 0.04
        let (tilt, bend, wave) = (about(1.6), about(1.3), about(3))
        return PenStroke(
            began: 0,
            points: (0...14).map { at in
                let part = CGFloat(at) / 14
                return PenPoint(
                    x: Double(x0 + (x1 - x0) * part),
                    y: Double(y + tilt * (part - 0.5) * 2 + bend * sin(part * .pi) + 0.35 * sin(part * 9 + wave)),
                    time: Double(part) * 0.22, force: 0.9 - 0.35 * Double(part))
            })
    }

    /// Under a letter and the way somebody is going: a short line with a hook at its end, in a square of side 1.
    mutating func place(isAcross: Bool) -> [PenStroke] {
        let (a, b, w) = (between(0.18, 0.26), between(0.76, 0.84), about(0.02))
        func at(_ along: CGFloat, _ off: CGFloat, _ time: Double) -> PenPoint {
            isAcross
                ? PenPoint(x: Double(along), y: Double(0.9 + off), time: time)
                : PenPoint(x: Double(0.9 + off), y: Double(along), time: time)
        }
        let line = (0...8).map { step -> PenPoint in
            let part = CGFloat(step) / 8
            return at(a + (b - a) * part, w * sin(part * .pi), Double(part) * 0.16)
        }
        return [
            PenStroke(began: 0, points: line),
            PenStroke(
                began: 0.2, points: [at(b - 0.13, -0.085 + w, 0), at(b - 0.05, -0.04, 0.03), at(b + 0.015, 0, 0.06)]),
        ]
    }

    /// A broad marker over each line of words: closed shapes, with the slanted ends of its tip and edges that are not
    /// quite straight. The lines overlap where the hand came back.
    mutating func marker(_ lines: [CGRect]) -> [[CGPoint]] {
        let lean = between(2, 4.5)
        return lines.map { line in
            let (x0, x1) = (line.minX - between(2, 7), line.maxX + between(3, 12))
            let (top, foot) = (line.minY + between(-0.5, 1.5), line.maxY + between(-0.5, 1.5))
            let (tilt, phase) = (about(1.1), about(3))
            let steps = max(4, Int((x1 - x0) / 18))
            var (over, under): ([CGPoint], [CGPoint]) = ([], [])
            for at in 0...steps {
                let part = CGFloat(at) / CGFloat(steps)
                let sway = tilt * (part - 0.5) * 2 + 0.5 * sin(part * 7 + phase)
                over.append(CGPoint(x: x0 + lean + (x1 - x0) * part, y: top + sway + about(0.35)))
                under.append(CGPoint(x: x0 + (x1 - x0) * part, y: foot + sway + about(0.35)))
            }
            return over + under.reversed()
        }
    }
}
