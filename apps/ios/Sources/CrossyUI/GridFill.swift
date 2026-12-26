// Cell background precedence, exactly as root DESIGN.md §10 orders it:
// black square > current cell > check highlight > cross-reference highlight >
// active word > teammate-here > default. One resolver, pinned by GridFillTests, so
// the order can never fork between grounds or code paths.

import CoreGraphics

/// What paints a cell's background. Cases are declared in precedence order.
public enum CellFill: Equatable, Sendable, CaseIterable {
    case block
    case current
    /// Room-check styling lands with the consolidated check control (the store applies
    /// puzzleChecked's seq today and renders nothing, PROTOCOL §10, D27); the level is
    /// declared now so the marks slot into the pinned order later without reordering
    /// anything.
    case check
    /// The clue under the cursor names this cell's word ("With 27-Down"): a faint
    /// tint relative to the selection. Below check, above the active word, so a
    /// checked cell reads first and a referenced cell outranks the active word
    /// where the two words cross (root DESIGN.md §10, the web's order).
    case crossReference
    case activeWord
    case teammate
    case base

    /// Resolve one cell's fill from its flags. The flash is not a background level:
    /// it paints above everything and decays (GridFlash), per the web renderer and
    /// PROTOCOL.md §8.
    public static func resolve(
        isBlock: Bool,
        isCurrent: Bool,
        isChecked: Bool,
        isCrossReferenced: Bool,
        inActiveWord: Bool,
        hasTeammate: Bool
    ) -> CellFill {
        if isBlock { return .block }
        if isCurrent { return .current }
        if isChecked { return .check }
        if isCrossReferenced { return .crossReference }
        if inActiveWord { return .activeWord }
        if hasTeammate { return .teammate }
        return .base
    }
}

/// The rims of the outlined mark style (BoardMarkStyle.outlined; owner direction
/// 2026-12-05, "cursor by shape, dark board contrast", made optional the same day). Your
/// cursor is a coat plus a firm rim; your word a lighter coat plus one outline round the
/// whole run, so the word reads as one object and its axis is plain; a friend's cursor
/// is a rim with no coat, their word a hairline. One set for both grounds: the tokens
/// carry the ground difference, never the code path. The coats of both styles live on
/// BoardMarkStyle.
public enum BoardPaint {
    /// Rim widths in screen points, held constant across zoom (`units`).
    public static let cursorRimPoints: CGFloat = 2.5
    public static let wordRimPoints: CGFloat = 1.25
    public static let teammateRimPoints: CGFloat = 1.5
    public static let teammateWordRimPoints: CGFloat = 0.5

    /// The non-text contrast floor every rim clears against the paper it meets
    /// (WCAG 1.4.11; GridGround.rim).
    public static let rimFloor: Double = 3

    /// The least contrast of an initial on its person's colour (GridGround.initialInk): bold,
    /// drawn large in its circle, and never the only thing that says who it is.
    public static let initialFloor: Double = 3

    /// Points to module units at the camera's scale, so a 2 pt rim draws 2 pt at any
    /// zoom. Capped at an eighth of the cell so a far zoom-out never lets a rim swallow
    /// its square.
    public static func units(points: CGFloat, scale: CGFloat) -> CGFloat {
        min(points / max(scale, .leastNonzeroMagnitude), GridModule.unit / 8)
    }
}

/// Pencil mode's mark on the current cell (D33): a graphite bar along the square's foot,
/// under the glyph's baseline, so the next letter's style shows where the eyes already
/// are. Its weight is held in screen points across zoom, like the rims, and capped so a
/// far zoom-out never lets it climb into the letter.
public enum PencilUnderline {
    /// The bar's weight in screen points.
    public static let weightPoints: CGFloat = 2
    /// The bar's length as a share of the square, centred.
    static let lengthShare: CGFloat = 0.5
    /// The gap between the bar and the square's bottom edge, in module units.
    static let footInset: CGFloat = 1

    /// The bar's rect in module units for a square at the camera's scale.
    public static func rect(in cell: CGRect, scale: CGFloat) -> CGRect {
        let room = cell.height - GridModule.glyphBaseline - footInset
        let weight = min(weightPoints / max(scale, .leastNonzeroMagnitude), room)
        let length = cell.width * lengthShare
        return CGRect(
            x: cell.midX - length / 2, y: cell.maxY - footInset - weight,
            width: length, height: weight)
    }
}
