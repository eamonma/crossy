// Capitals written by nobody: each letter's lines, a little different every time. A letter is compared with them where the
// writer has none of their own, and the tests and the demo room write with them. Real handwriting is less tidy, so nothing
// counted with these says how well a hand is read.

import Foundation

public enum MadeUpLetters {
    public static let alphabet: [Character] = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZ")

    /// What a letter is compared with, three ways to write each.
    static let shapes: [Character: [LetterShape]] = Dictionary(
        uniqueKeysWithValues: alphabet.map { one in
            (one, (1...3).map { LetterShape(letter(one, seed: $0, untidy: $0 == 1 ? 0.1 : 1)) })
        })

    /// A letter in a square, from its corner. The same seed writes the same letter.
    public static func letter(_ letter: Character, seed: UInt64, untidy: Double = 1) -> [PenStroke] {
        guard let lines = Self.lines[letter] else { return [] }
        var dice = Dice(state: seed &* 0x9E37_79B9_7F4A_7C15 &+ UInt64(letter.asciiValue ?? 0))
        func about(_ size: Double) -> Double { (dice.next() * 2 - 1) * size * untidy }
        let tall = 0.58 + about(0.07)
        let wide = tall * (0.74 + about(0.12)) * (letter == "M" || letter == "W" ? 1.2 : 1)
        let (slant, turn) = (about(0.16), about(0.07))
        let (left, top) = ((1 - wide) / 2 + about(0.05), (1 - tall) / 2 + 0.04 + about(0.05))
        var began = 0.0
        return lines.map { line in
            // A slow sway along the line, and its ends not quite where they were meant.
            let (swayX, swayY) = (about(0.028), about(0.028))
            let (phase, offX, offY) = (about(3), about(0.035), about(0.035))
            var points: [PenPoint] = []
            let dense = filled(line)
            for (at, point) in dense.enumerated() {
                let along = Double(at) / Double(max(1, dense.count - 1))
                let u = point.x + offX + swayX * sin(along * 5 + phase)
                let v = point.y + offY + swayY * cos(along * 4 + phase)
                let x = (u - 0.5) * wide - (v - 0.5) * tall * slant
                let y = (v - 0.5) * tall + (u - 0.5) * wide * turn
                let ends = min(1, min(along, 1 - along) * 6 + 0.45)
                points.append(
                    PenPoint(
                        x: left + wide / 2 + x, y: top + tall / 2 + y, time: Double(at) / 120, force: 0.7 * ends + 0.25,
                        azimuth: 0.8))
            }
            defer { began += Double(dense.count) / 120 + 0.11 + dice.next() * 0.08 }
            return PenStroke(began: began, points: points)
        }
    }

    private struct Dice {
        var state: UInt64
        mutating func next() -> Double {
            state &+= 0x9E37_79B9_7F4A_7C15
            var z = state
            z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
            z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
            return Double((z ^ (z >> 31)) >> 11) / Double(1 << 53)
        }
    }

    private typealias Spot = (x: Double, y: Double)

    /// A point about every 24th of the letter's height.
    private static func filled(_ line: [Spot]) -> [Spot] {
        var all: [Spot] = []
        for (from, to) in zip(line, line.dropFirst()) {
            let steps = max(1, Int(hypot(to.x - from.x, to.y - from.y) * 24))
            for step in 0..<steps {
                let part = Double(step) / Double(steps)
                all.append((from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part))
            }
        }
        return all + line.suffix(1)
    }

    private static func line(_ numbers: Double...) -> [Spot] {
        stride(from: 0, to: numbers.count, by: 2).map { (numbers[$0], numbers[$0 + 1]) }
    }

    /// Part of an oval, in degrees: 0 is the right, 90 the foot.
    private static func arc(_ x: Double, _ y: Double, _ rx: Double, _ ry: Double, _ from: Double, _ to: Double) -> [Spot] {
        (0...24).map {
            let angle = (from + (to - from) * Double($0) / 24) * .pi / 180
            return (x + rx * cos(angle), y + ry * sin(angle))
        }
    }

    /// In a letter one unit wide and one tall.
    private static let lines: [Character: [[Spot]]] = [
        "A": [line(0.5, 0, 0, 1), line(0.5, 0, 1, 1), line(0.2, 0.62, 0.8, 0.62)],
        "B": [
            line(0.08, 0, 0.08, 1),
            line(0.08, 0, 0.4, 0) + arc(0.4, 0.24, 0.42, 0.24, -90, 90) + line(0.08, 0.48, 0.45, 0.48)
                + arc(0.45, 0.74, 0.5, 0.26, -90, 90) + line(0.08, 1),
        ],
        "C": [arc(0.55, 0.5, 0.52, 0.5, -48, -312)],
        "D": [line(0.08, 0, 0.08, 1), line(0.08, 0, 0.35, 0) + arc(0.35, 0.5, 0.62, 0.5, -90, 90) + line(0.08, 1)],
        "E": [line(0.1, 0, 0.1, 1), line(0.1, 0, 0.92, 0), line(0.1, 0.48, 0.78, 0.48), line(0.1, 1, 0.95, 1)],
        "F": [line(0.1, 0, 0.1, 1), line(0.1, 0, 0.95, 0), line(0.1, 0.47, 0.78, 0.47)],
        "G": [arc(0.52, 0.5, 0.5, 0.5, -48, -350) + line(1, 0.56, 0.62, 0.56)],
        "H": [line(0.08, 0, 0.08, 1), line(0.92, 0, 0.92, 1), line(0.08, 0.5, 0.92, 0.5)],
        "I": [line(0.5, 0, 0.5, 1)],
        "J": [line(0.72, 0, 0.72, 0.7) + arc(0.4, 0.7, 0.32, 0.3, 0, 170)],
        "K": [line(0.1, 0, 0.1, 1), line(0.9, 0, 0.12, 0.55), line(0.35, 0.42, 0.95, 1)],
        "L": [line(0.12, 0, 0.12, 1, 0.9, 1)],
        "M": [line(0.05, 1, 0.12, 0, 0.5, 0.7, 0.88, 0, 0.95, 1)],
        "N": [line(0.08, 1, 0.08, 0, 0.92, 1, 0.92, 0)],
        "O": [arc(0.5, 0.5, 0.5, 0.5, -95, -450)],
        "P": [line(0.1, 0, 0.1, 1), line(0.1, 0, 0.45, 0) + arc(0.45, 0.27, 0.47, 0.27, -90, 90) + line(0.1, 0.54)],
        "Q": [arc(0.5, 0.48, 0.5, 0.48, -95, -450), line(0.6, 0.7, 1, 1.05)],
        "R": [
            line(0.1, 0, 0.1, 1),
            line(0.1, 0, 0.45, 0) + arc(0.45, 0.25, 0.45, 0.25, -90, 90) + line(0.14, 0.5, 0.4, 0.5, 0.95, 1),
        ],
        "S": [arc(0.5, 0.25, 0.42, 0.25, -30, -270) + arc(0.5, 0.75, 0.45, 0.25, -90, 150)],
        "T": [line(0, 0, 1, 0), line(0.5, 0, 0.5, 1)],
        "U": [line(0.06, 0, 0.06, 0.6) + arc(0.5, 0.6, 0.44, 0.4, 180, 0) + line(0.94, 0)],
        "V": [line(0.02, 0, 0.5, 1, 0.98, 0)],
        "W": [line(0, 0, 0.25, 1, 0.5, 0.3, 0.75, 1, 1, 0)],
        "X": [line(0.05, 0, 0.95, 1), line(0.95, 0, 0.05, 1)],
        "Y": [line(0.03, 0, 0.5, 0.5), line(0.97, 0, 0.5, 0.5, 0.5, 1)],
        "Z": [line(0.05, 0, 0.95, 0, 0.05, 1, 0.97, 1)],
    ]
}
