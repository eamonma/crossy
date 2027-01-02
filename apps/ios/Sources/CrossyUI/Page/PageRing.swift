// A ring told from a note (design/solve/UX.md, "On paper"). A loop round a clue is a ring unless it is plainly something
// else: it may be tight or loose, left open, drawn past its start or twice, and made of two lines. Pure.

import CoreGraphics
import CrossyPen
import Foundation

enum PageRing {
    /// A clue as it is printed: its number, and a box round the words themselves and not round their column.
    struct Print: Equatable, Sendable {
        let number: CGRect
        let words: CGRect
        /// The words line by line. What is after a short one is white.
        let lines: [CGRect]

        init(number: CGRect, lines: [CGRect]) {
            (self.number, self.lines, words) = (number, lines, lines.reduce(.null) { $0.union($1) })
        }
        var all: CGRect { number.union(words) }
    }

    /// The clues it goes round, from the top, by their ids; none where it is no ring.
    static func around(_ strokes: [PenStroke], _ clues: [String: Print]) -> [String] {
        let box = strokes.frame
        guard !box.isNull, box.height > 12, box.width > 15, isLoop(strokes, in: box) else { return [] }
        // A ring stands over and under the line it is round. Two letters of a note in the white are no taller than it.
        let clues = clues.filter { box.height > $0.value.number.height * 1.2 }
        func inside(_ rect: CGRect) -> CGFloat {
            let both = rect.intersection(box)
            return both.isNull ? 0 : both.width * both.height / max(1, rect.width * rect.height)
        }
        func named(_ found: [String: Print]) -> [String] {
            found.sorted { ($0.value.all.minY, $0.key) < ($1.value.all.minY, $1.key) }.map(\.key)
        }
        // Round the words. A ring has some of the lines over and under it inside as well, but not their middles.
        let core = box.insetBy(dx: 0, dy: box.height * 0.12)
        let whole = clues.filter {
            inside($0.value.words) > 0.5 && (core.minY...core.maxY).contains($0.value.words.midY)
        }
        if !whole.isEmpty { return named(whole) }
        // Round the number, or round a part of a long clue.
        let part = clues.filter {
            inside($0.value.number) > 0.6 && core.contains(CGPoint(x: $0.value.number.midX, y: $0.value.number.midY))
        }
        if !part.isEmpty { return named(part) }
        let middle = CGPoint(x: box.midX, y: box.midY)
        return clues.filter { clue in
            clue.value.number.contains(middle) || clue.value.lines.contains { $0.contains(middle) }
        }.min { $0.key < $1.key }.map { [$0.key] } ?? []
    }

    /// The line goes most of the way round its own middle, and keeps away from it.
    private static func isLoop(_ strokes: [PenStroke], in box: CGRect) -> Bool {
        let parts = 40
        var seen = Set<Int>()
        var (near, count) = (0, 0)
        for stroke in strokes {
            var last: Double?
            for point in stroke.points {
                let x = (point.x - Double(box.midX)) / Double(box.width) * 2
                let y = (point.y - Double(box.midY)) / Double(box.height) * 2
                count += 1
                if hypot(x, y) < 0.4 {
                    near += 1
                    last = nil
                    continue
                }
                let angle = atan2(y, x)
                var step = last.map { angle - $0 } ?? 0
                if step > .pi { step -= 2 * .pi } else if step < -.pi { step += 2 * .pi }
                let from = last ?? angle
                let many = max(1, Int(abs(step) / 0.08))
                for one in 0...many {
                    let turn = (from + step * Double(one) / Double(many)) / (2 * .pi)
                    seen.insert(Int(((turn - turn.rounded(.down)) * Double(parts)).rounded(.down)) % parts)
                }
                last = angle
            }
        }
        // Half a ring seen from the middle of its own box lacks a quarter of the way round, and a ring left open by a
        // fifth lacks a fifth.
        var (gap, widest) = (0, 0)
        for part in 0..<parts * 2 {
            gap = seen.contains(part % parts) ? 0 : gap + 1
            widest = max(widest, gap)
        }
        return count > 0 && near * 8 < count && widest * 100 <= parts * 22
    }
}

extension [PenStroke] {
    /// Round the middle of the lines, without their thickness. Null with no points.
    var frame: CGRect {
        guard contains(where: { !$0.points.isEmpty }) else { return .null }
        let box = box
        return CGRect(x: box.left, y: box.top, width: box.width, height: box.height)
    }
}
