// How a board that has stepped back looks on this app's paper (design/solve/SALIENCE.md Y7 to
// Y11): friends' marks at half, the linked entries in your own colour, louder than your word and
// quieter than your square. One flat tint: no pulse, no ring, no outline. The floors are held by
// SalienceContrastTests over every ground and roster colour.

import CrossyDesign
import Foundation

public enum SaliencePaint {
    /// The linked entry's coat of your colour while the board is back, in both mark styles. At
    /// rest it is BoardMarkStyle.crossReferenceAlpha.
    public static let linkedAlpha: Double = 0.20

    /// The linked coat with the board `level` of the way back.
    public static func linkedAlpha(_ style: BoardMarkStyle, level: Double) -> Double {
        style.crossReferenceAlpha + (linkedAlpha - style.crossReferenceAlpha) * level
    }

    /// A pencil letter on a linked square: deepened toward ink only as far as 4.5:1 needs, as on
    /// a called word (Y11). `wash` is a call's coat over it, when one shows.
    public static func pencil(
        tint: RGBColor, alpha: Double, wash: RGBColor? = nil, ground: GridGround
    ) -> RGBColor {
        var square = ground.board.cell.mixed(toward: tint, amount: alpha)
        if let wash { square = square.mixed(toward: wash, amount: FlarePaint.washAlpha) }
        return FlarePaint.pencil(onWash: square, ground: ground)
    }
}

/// One frame of a board that is stepping back, stepped back or coming forward: who stays forward,
/// and how far back it is.
public struct SalienceFrame: Equatable, Sendable {
    public let salience: Salience
    public let level: Double

    public init(salience: Salience, level: Double) {
        self.salience = salience
        self.level = level
    }

    /// How much of its strength a layer gives up on one square right now.
    public func yield(_ layer: BoardLayer, at square: Int) -> Double {
        layer.tier == .back ? salience.yield(square) * level : 0
    }

    /// The same for a mark that covers several squares (Y6).
    public func yield(_ layer: BoardLayer, covering squares: Set<Int>) -> Double {
        layer.tier == .back ? salience.yield(covering: squares) * level : 0
    }

    /// The same for the stickers, one layer that steps back whole, forward squares included,
    /// because a sticker hides the letters under it (Y6).
    public var stickers: Double {
        BoardLayer.sticker.tier == .back ? Salience.stepBack * level : 0
    }
}
