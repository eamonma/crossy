// Writing with nobody's hand, for the demo room and its pictures: a simulator has no Pencil. The lines go in where the
// Pencil's do, at the pace they were made up to be written at.

import CrossyHand
import CrossyPen
import Foundation

struct PenScript: Equatable {
    /// Nil scribbles out what is there.
    let letter: Character?
    let cell: Int
}

extension BoardPen {
    func rehearse(_ script: [PenScript], done: @escaping @MainActor () -> Void = {}) {
        Task {
            for (at, one) in script.enumerated() {
                let corner = (x: Double(one.cell % max(1, cols)), y: Double(one.cell / max(1, cols)))
                let strokes = one.letter.map { MadeUpLetters.letter($0, seed: UInt64(at + 3)) } ?? [Self.scribble]
                var up = 0.0
                for stroke in strokes {
                    try? await Task.sleep(for: .seconds(stroke.began - up))
                    up = stroke.ended
                    let began = ProcessInfo.processInfo.systemUptime
                    let whole = PenStroke(began: began, points: stroke.moved(by: corner.x, corner.y).points)
                    comesDown(at: began)
                    for count in stride(from: 1, to: whole.points.count, by: 2) {
                        draw(PenStroke(began: began, points: Array(whole.points.prefix(count))), .drawing)
                        try? await Task.sleep(for: .milliseconds(16))
                    }
                    draw(whole, .lifted)
                    goesUp(at: ProcessInfo.processInfo.systemUptime, wasPress: false)
                }
                if at + 1 < script.count { try? await Task.sleep(for: .milliseconds(150)) }
            }
            done()
        }
    }

    private static let scribble = PenStroke(
        began: 0,
        points: (0...60).map { at in
            let way = abs(Double(at % 20) - 10) / 10
            return PenPoint(x: 0.12 + way * 0.76, y: 0.2 + Double(at) / 100, time: Double(at) / 120)
        })
}

/// Hands for the demo's friends, written by nobody.
public enum MadeUpHand {
    public static func text(_ letter: Character, seed: UInt64) -> String? {
        Hand(MadeUpLetters.letter(letter, seed: seed, untidy: 1.3))?.text
    }
}
