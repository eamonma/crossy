// How a square's letters sit at rest (design/solve/REBUS.md R20 to R24), in the board's own
// 36-unit square: a type ladder, not one shrink. The Swift twin of apps/web/src/ui/rebusFace.ts,
// with the same rungs and breaks. One letter is the 24-unit glyph. Two to four stay on one line, a step
// smaller each. Five to ten break onto two lines, the longer on top, so ten letters stand about 9
// units tall instead of a thread. Pure, so the solve board, the endgame's stage, its word view,
// its replay and the kiln all read one answer (SquareText scales it to their square).

import CoreGraphics

public struct RebusFace: Equatable, Sendable {
    /// The square's side, in its own units (GridModule's module).
    public static let cell: CGFloat = GridModule.unit
    /// The width a line may fill: the square less a 2-unit margin each side.
    public static let inkWidth: CGFloat = 32
    /// The width when a friend's puck stands in the square's corner (R22), set toward the start:
    /// x 2 to 25, so the lines end where the friend's puck begins.
    public static let narrowInkWidth: CGFloat = 23
    /// Each character's advance in ems: SF Pro semibold at 6 pt, about the smallest a rebus draws
    /// at on a phone's 15 by 15 board, where the Text cut and its small-size tracking run widest.
    /// Measured with Core Text and pinned by RebusFaceTests.
    /// R20 lets a platform tune sizes to its face, keeping the rungs and breaks: a line takes its
    /// rung's size, or less when its own letters are wide (MOON, WWW), so it always fits (R21).
    static let advances: [Character: CGFloat] = [
        "A": 0.751, "B": 0.720, "C": 0.772, "D": 0.780, "E": 0.652, "F": 0.628, "G": 0.795,
        "H": 0.808, "I": 0.340, "J": 0.618, "K": 0.731, "L": 0.625, "M": 0.935, "N": 0.799,
        "O": 0.821, "P": 0.700, "Q": 0.821, "R": 0.719, "S": 0.701, "T": 0.691, "U": 0.792,
        "V": 0.744, "W": 1.034, "X": 0.751, "Y": 0.729, "Z": 0.710, "0": 0.705, "1": 0.534,
        "2": 0.669, "3": 0.694, "4": 0.711, "5": 0.687, "6": 0.706, "7": 0.632, "8": 0.714,
        "9": 0.706,
    ]

    /// The advance of a character outside the table, at the table's wide end.
    static let fallbackAdvance: CGFloat = 0.8

    /// A line's width in ems, tracking included.
    public static func ems(_ line: String) -> CGFloat {
        line.reduce(0) { $0 + (advances[$1] ?? fallbackAdvance) + trackingEms }
    }
    /// SF Pro's cap height in ems, the same figure GridModule.capCenterY converts baselines with.
    public static let capHeight: CGFloat = 0.72
    /// Small capitals take about 3% tracking (R20); a single letter takes none.
    public static let trackingEms: CGFloat = 0.03
    /// Lines' pitch in ems: tight, since there are only ever two and both are capitals.
    public static let linePitch: CGFloat = 1.08

    /// The ladder: each length's size in units on the full width. One line to four, two from five.
    static let ladder: [CGFloat] = [0, 24, 17, 14, 11.5, 11, 11, 10, 10, 9.2, 9.2]

    /// The lines, top to bottom; empty for an empty value.
    public let lines: [String]
    /// The type size, in square units.
    public let size: CGFloat
    /// Each line's baseline, in square units from the square's top.
    public let baselines: [CGFloat]
    /// The lines' centre, in square units from the square's left.
    public let x: CGFloat
    /// The tracking, in square units.
    public let tracking: CGFloat

    /// Each line's cap centre, in square units from the square's top: where anchored drawing
    /// puts it.
    public var centres: [CGFloat] { baselines.map { $0 - size * Self.capHeight / 2 } }

    /// The single glyph's visual centre, which every rung shares, so a square's letters never
    /// jump up or down as an entry grows. R20 lets a platform keep its own centre as long as
    /// every rung shares it, fits, and clears the clue number and the pencil underline. The 32
    /// baseline's centre (23.36) put the two-line rungs' feet on the underline (D33), so iOS
    /// raises it to 22, the highest centre at which every rung clears the underline at its
    /// heaviest (top at 32) while the tallest still sits under the number.
    public static let centreY: CGFloat = 22

    /// The face of a square holding `value`. `narrow` when a friend's puck stands in the corner:
    /// a rebus fits the narrower width, set toward the start. A single letter keeps its size and
    /// place either way, since its step clear of the puck is the board's (GridModule.glyphShift).
    public static func of(_ value: String, narrow: Bool = false) -> RebusFace {
        let n = min(value.count, ladder.count - 1)
        if n == 0 {
            return RebusFace(lines: [], size: 0, baselines: [], x: cell / 2, tracking: 0)
        }
        if n == 1 {
            let size = GridModule.glyphFontSize
            return RebusFace(
                lines: [value], size: size, baselines: [centreY + size * capHeight / 2],
                x: cell / 2, tracking: 0)
        }
        let lines = split(value)
        let width = narrow ? narrowInkWidth : inkWidth
        let widest = lines.map(ems).max() ?? 1
        let size = min(ladder[n], width / widest)
        let cap = size * capHeight
        let pitch = size * linePitch
        // Centre the block on the glyph's centre: one line's cap middle, or two lines' shared
        // middle half a pitch either side.
        let firstMiddle = centreY - CGFloat(lines.count - 1) * pitch / 2
        let baselines = lines.indices.map { firstMiddle + CGFloat($0) * pitch + cap / 2 }
        let x = narrow ? 2 + narrowInkWidth / 2 : cell / 2
        return RebusFace(
            lines: lines, size: size, baselines: baselines, x: x, tracking: size * trackingEms)
    }

    /// The lines a value's length calls for: two from five letters, the longer on top.
    private static func split(_ value: String) -> [String] {
        guard value.count > 4 else { return [value] }
        let top = (value.count + 1) / 2
        return [String(value.prefix(top)), String(value.dropFirst(top))]
    }
}

/// One line of a square's value, placed for drawing: the text, its size and tracking in points,
/// and the point its cap centre sits on (anchor it at its centre).
public struct SquareLine: Equatable, Sendable {
    public let text: String
    public let size: CGFloat
    public let tracking: CGFloat
    public let at: CGPoint
}

/// The ladder scaled to a square on any surface (R24). Every caller keeps its own single-letter
/// placement: `centre` is where it draws a single glyph's centre today, and a rebus's lines stand
/// around that same point, so a board that centres its letters differently keeps doing so.
public enum SquareText {
    /// A square's single-glyph centre on the solve board, in module units: centred across, its
    /// cap middle on the ladder's shared centre (RebusFace.centreY).
    public static func boardCentre(origin: CGPoint) -> CGPoint {
        CGPoint(x: origin.x + GridModule.glyphCenterX, y: origin.y + RebusFace.centreY)
    }

    /// The lines of `value` in a square `side` points across whose single glyph centres on
    /// `centre`. `singleShift` is a single letter's step aside for a friend's puck, in module
    /// units; `narrow` sets a rebus on the narrow width instead (R22).
    public static func lines(
        _ value: String, side: CGFloat, centre: CGPoint, singleShift: CGFloat = 0,
        narrow: Bool = false
    ) -> [SquareLine] {
        let scale = side / GridModule.unit
        let face = RebusFace.of(value, narrow: narrow)
        if face.lines.count == 1, value.count == 1 {
            return [
                SquareLine(
                    text: value, size: face.size * scale, tracking: 0,
                    at: CGPoint(x: centre.x + singleShift * scale, y: centre.y))
            ]
        }
        let x = centre.x + (face.x - RebusFace.cell / 2) * scale
        return zip(face.lines, face.centres).map { line, centreY in
            SquareLine(
                text: line, size: face.size * scale, tracking: face.tracking * scale,
                at: CGPoint(x: x, y: centre.y + (centreY - RebusFace.centreY) * scale))
        }
    }
}
