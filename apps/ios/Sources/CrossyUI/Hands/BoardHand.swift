// A letter on the board in the hand it was written in (PROTOCOL.md section 4, D54; packages/hand/HAND.md): its shape, and
// the colour of whoever wrote it. The board puts it where the printed letter would be, under the same camera and over the
// same squares, and everything else about the square is as it was.

import CrossyDesign
import CrossyHand
import CrossyStore
import SwiftUI

public struct BoardHand: Equatable, Sendable {
    /// As it came. Two with the same text are the same shape.
    let text: String
    /// To fill, in a square of side 1.
    let path: Path
    /// The writer's colour on this ground, or nil for the board's own ink: this person's letters, and a finished board's.
    let color: CrossyDesign.RGBColor?

    public static func == (a: BoardHand, b: BoardHand) -> Bool { a.text == b.text && a.color == b.color }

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

extension GameStore {
    /// The hands on a board that is over, all in ink.
    @MainActor
    func finishedHands(_ puzzle: GridPuzzle) -> [Int: BoardHand] {
        guard status == .completed else { return [:] }
        return (0..<puzzle.cellCount).reduce(into: [:]) { found, cell in
            guard let hand = renderHand(cell), let path = HandShapes.shared.path(hand) else { return }
            found[cell] = BoardHand(text: hand, path: path, color: nil)
        }
    }
}

private struct WrittenHandsKey: EnvironmentKey {
    static let defaultValue: [Int: BoardHand] = [:]
}

extension EnvironmentValues {
    /// The finished board's letters that were written by hand, for the endgame's stage and its tiles.
    var writtenHands: [Int: BoardHand] {
        get { self[WrittenHandsKey.self] }
        set { self[WrittenHandsKey.self] = newValue }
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

    /// How much ink there is in a friend's colour: enough that the palest reads on a bare square. The website's own.
    static let ink = 0.15

    /// A friend's colour with a little ink in it, and more only where this square asks for it: the website's hands stand
    /// on every square alike, and a pale one is lost there on a tint or a check.
    static func color(
        _ color: CrossyDesign.RGBColor, on paper: CrossyDesign.RGBColor, ink: CrossyDesign.RGBColor
    ) -> CrossyDesign.RGBColor {
        for amount in stride(from: Self.ink, through: 1, by: 0.05) {
            let candidate = color.mixed(toward: ink, amount: amount)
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

    /// The thinnest a line is drawn, in squares: about a stem of the printed letter. A pen's lines are wider, so it is for
    /// the ones that would fade on a phone.
    static let least = 0.05
}
