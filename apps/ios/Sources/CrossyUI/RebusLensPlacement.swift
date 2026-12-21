// Where the rebus lens stands (design/solve/REBUS.md R6, R8), as data. The board's rule is the
// web's (apps/web/src/ui/lensPlacement.ts): above an across word's square, below it on the top
// row; beside a down word's square on the side with more room; flush with the square's own side
// near the board's edges and centred elsewhere. So the word in hand is never covered, only a strip
// of its neighbours.
//
// The phone adds its own joinery: the board may be zoomed and panned, so the lens is placed
// against its square's on-screen rect (through the grid camera) and kept inside the board's
// visible window. Along its side it slides back in; across its side it flips to the other side
// when its own has no room, so it still never stands over the word.

import CoreGraphics

public struct RebusLensPlacement: Equatable, Sendable {
    /// The side of its square the lens stands on. Screen sides: the board never mirrors.
    public enum Side: Equatable, Sendable {
        case above, below, left, right
    }

    /// Along the square's edge: flush with its start, centred, or flush with its end.
    public enum Align: Equatable, Sendable {
        case start, center, end
    }

    public let side: Side
    public let align: Align

    public init(side: Side, align: Align) {
        self.side = side
        self.align = align
    }

    /// The gap between the square and the lens, in points.
    public static let gap: CGFloat = 6

    /// The lens's letters against the board's square (R8): about 0.62 of it, never under 20 pt
    /// or over 30, so they read at a glance and never shout.
    public static func typeSize(squarePoints: CGFloat) -> CGFloat {
        min(30, max(20, squarePoints * 0.62))
    }

    /// The board's rule (R6) for the cursor's square and direction.
    public static func place(cols: Int, rows: Int, cell: Int, isAcross: Bool) -> RebusLensPlacement {
        let row = cell / max(cols, 1)
        let col = cell % max(cols, 1)
        if isAcross {
            return RebusLensPlacement(
                side: row == 0 ? .below : .above, align: align(col, of: cols))
        }
        return RebusLensPlacement(
            side: Double(col) < Double(cols) / 2 ? .right : .left, align: align(row, of: rows))
    }

    private static func align(_ index: Int, of count: Int) -> Align {
        let third = Double(count) / 3
        if Double(index) < third { return .start }
        if Double(index) >= Double(count) - third { return .end }
        return .center
    }

    /// The side the lens ends up on: its own, or the opposite when its own has no room inside
    /// `bounds` and the opposite does.
    public static func resolvedSide(
        square: CGRect, lens: CGSize, side: Side, bounds: CGRect
    ) -> Side {
        func fits(_ side: Side) -> Bool {
            switch side {
            case .above: return square.minY - gap - lens.height >= bounds.minY
            case .below: return square.maxY + gap + lens.height <= bounds.maxY
            case .left: return square.minX - gap - lens.width >= bounds.minX
            case .right: return square.maxX + gap + lens.width <= bounds.maxX
            }
        }
        let opposite: Side
        switch side {
        case .above: opposite = .below
        case .below: opposite = .above
        case .left: opposite = .right
        case .right: opposite = .left
        }
        return !fits(side) && fits(opposite) ? opposite : side
    }

    /// The lens's frame beside `square` (both in the board's on-screen points), kept inside
    /// `bounds` along its side.
    public static func frame(
        square: CGRect, lens: CGSize, placement: RebusLensPlacement, bounds: CGRect
    ) -> CGRect {
        let side = resolvedSide(square: square, lens: lens, side: placement.side, bounds: bounds)
        var origin = CGPoint.zero
        switch side {
        case .above, .below:
            origin.y = side == .above ? square.minY - gap - lens.height : square.maxY + gap
            switch placement.align {
            case .start: origin.x = square.minX
            case .center: origin.x = square.midX - lens.width / 2
            case .end: origin.x = square.maxX - lens.width
            }
            origin.x = clamp(origin.x, lens.width, bounds.minX, bounds.maxX)
        case .left, .right:
            origin.x = side == .left ? square.minX - gap - lens.width : square.maxX + gap
            switch placement.align {
            case .start: origin.y = square.minY
            case .center: origin.y = square.midY - lens.height / 2
            case .end: origin.y = square.maxY - lens.height
            }
            origin.y = clamp(origin.y, lens.height, bounds.minY, bounds.maxY)
        }
        return CGRect(origin: origin, size: lens)
    }

    /// Slides a span back inside [low, high], favouring its start when it cannot fit at all.
    private static func clamp(
        _ start: CGFloat, _ length: CGFloat, _ low: CGFloat, _ high: CGFloat
    ) -> CGFloat {
        max(low, min(start, high - length))
    }
}
