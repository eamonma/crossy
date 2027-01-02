// Writing on the page with nobody's hand, for the demo room and its pictures: a simulator has no Pencil. The lines go in
// where the Pencil's do.

import CoreGraphics
import CrossyPen
import Foundation

enum PageScript: Equatable {
    /// Round a clue.
    case ring(String)
    /// Beside a clue, or under the board with none.
    case note(String, by: String?)
    /// Over whatever was written last.
    case rub
}

extension Paper {
    func rehearse(_ script: [PageScript]) {
        Task {
            for (at, step) in script.enumerated() {
                switch step {
                case .ring(let clue):
                    guard let item = page.head?.id == clue ? page.head : page.item(clue) else { continue }
                    var hand = PageHand("somebody \(clue)")
                    await write([hand.ring(item.print.all)])
                    // The menu is up until somebody chooses, and the next line waits for it.
                    try? await Task.sleep(for: .seconds(1))
                case .note(let word, let clue):
                    let end = clue.flatMap { page.item($0)?.words.last }
                    let from = end.map { CGPoint(x: $0.maxX + 8, y: $0.minY - 2) }
                        ?? CGPoint(x: page.board.minX + 14, y: page.board.maxY + 12)
                    for (place, letter) in word.enumerated() {
                        await write(
                            MadeUpLetters.letter(letter, seed: UInt64(at * 7 + place + 30), untidy: 1.1)
                                .moved(by: Double(from.x) + Double(place) * 14, Double(from.y), scale: 20))
                    }
                case .rub:
                    guard let last = marks.all.last, let box = marks.places(on: page)[last.id]?.frame else { continue }
                    await write([Self.scribble(over: box)])
                }
                try? await Task.sleep(for: .milliseconds(400))
            }
        }
    }

    private func write(_ strokes: [PenStroke]) async {
        for stroke in strokes {
            let began = ProcessInfo.processInfo.systemUptime
            let whole = PenStroke(began: began, points: stroke.points)
            comesDown()
            for count in stride(from: 1, to: whole.points.count, by: 2) {
                draw(PenStroke(began: began, points: Array(whole.points.prefix(count))), .drawing)
                try? await Task.sleep(for: .milliseconds(12))
            }
            draw(whole, .lifted)
            goesUp()
            try? await Task.sleep(for: .milliseconds(60))
        }
    }

    private static func scribble(over box: CGRect) -> PenStroke {
        PenStroke(
            began: 0,
            points: (0...90).map { at in
                let way = abs(Double(at % 20) - 10) / 10
                return PenPoint(
                    x: Double(box.minX) + Double(box.width) * way, y: Double(box.minY) + Double(box.height) * Double(at) / 90,
                    time: Double(at) / 120)
            })
    }
}
