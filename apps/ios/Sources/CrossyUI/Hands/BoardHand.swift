// A letter on the board in the hand it was written in (PROTOCOL.md section 4, D54; packages/hand/HAND.md): its shape, and
// the colour of whoever wrote it. The board puts it where the printed letter would be, under the same camera and over the
// same squares, and everything else about the square is as it was.

import CrossyDesign
import CrossyHand
import CrossyStore
import SwiftUI

public struct BoardHand: Equatable, Sendable {
    /// To fill, in a square of side 1.
    let path: Path
    /// The writer's colour on this ground, or nil for the board's own ink: this person's letters, and a finished board's.
    let color: CrossyDesign.RGBColor?

    /// From the square of side 1 to a square of the board, in its module units.
    static func place(at origin: CGPoint) -> CGAffineTransform {
        CGAffineTransform(a: GridModule.unit, b: 0, c: 0, d: GridModule.unit, tx: origin.x, ty: origin.y)
    }
}

extension GraphicsContext {
    /// In the square whose corner this is.
    func drawHand(_ hand: BoardHand, at origin: CGPoint, color: Color) {
        var square = self
        square.concatenate(BoardHand.place(at: origin))
        square.fill(hand.path, with: .color(color))
    }
}

extension GridGround {
    /// The colour of somebody in this room, or of somebody who has left it.
    @MainActor
    func handColor(_ userId: String, in store: GameStore) -> CrossyDesign.RGBColor {
        rosterColor(
            store.participants.first { $0.userId == userId }
                .map { GridPresence.rosterColor(wireColor: $0.color, userId: userId) } ?? IdentityRoster.color(for: userId))
    }
}

/// How a hand is coloured, and how thin its lines may be. Pure.
enum HandPaint {
    /// A letter this large may be a little fainter than small type (WCAG 1.4.3).
    static let floor = 3.0

    struct Pair: Hashable {
        let color: CrossyDesign.RGBColor
        let paper: CrossyDesign.RGBColor
    }

    /// Somebody's colour, deepened toward ink only as far as it has to be to read on this paper.
    static func color(
        _ color: CrossyDesign.RGBColor, on paper: CrossyDesign.RGBColor, ink: CrossyDesign.RGBColor
    ) -> CrossyDesign.RGBColor {
        for step in 0...25 {
            let candidate = color.mixed(toward: ink, amount: Double(step) / 25)
            if candidate.contrast(with: paper) >= floor { return candidate }
        }
        return ink
    }

    /// What is under a letter: the square, and the one coat it wears.
    static func paper(
        _ fill: CellFill, ground: GridGround, style: BoardMarkStyle, tint: CrossyDesign.RGBColor,
        friend: CrossyDesign.RGBColor?, level: Double
    ) -> CrossyDesign.RGBColor {
        let cell = ground.board.cell
        switch fill {
        case .block: return ground.board.block
        case .check: return ground.board.check
        case .current: return cell.mixed(toward: tint, amount: style.cursorAlpha)
        case .crossReference:
            return cell.mixed(toward: tint, amount: SaliencePaint.linkedAlpha(style, level: level))
        case .activeWord: return cell.mixed(toward: tint, amount: style.wordAlpha)
        case .teammate: return friend.map { cell.mixed(toward: $0, amount: style.teammateAlpha) } ?? cell
        case .base: return cell
        }
    }

    /// A line thinner than this fades, in points.
    private static let leastPoints = 1.5
    /// A pen's thinnest line, in squares.
    private static let thinnest = 0.05

    /// The thinnest a line may be on a square this many points wide, in squares. It goes in steps of a 64th, so that a
    /// pinch makes the letters' shapes again only a few times on its way.
    static func least(square: CGFloat) -> Double {
        let needed = leastPoints / Double(max(1, square))
        return needed <= thinnest ? 0 : (needed * 64).rounded(.up) / 64
    }
}
