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

/// How the board paints the levels above (owner direction 2026-12-05, "cursor by shape,
/// dark board contrast"). The rule: yours is filled, theirs is outlined. Your cursor is
/// a coat plus a firm rim; your word a lighter coat plus one outline round the whole
/// run, so the word reads as one object and its axis is plain; a friend's cursor is a
/// rim with no coat (the teammate level keeps its place in the precedence and paints
/// the bare square), their word a hairline. Shape carries the meaning, so the board
/// reads in greyscale and for the weakest roster slot. One set for both grounds: the
/// tokens carry the ground difference, never the code path.
public enum BoardPaint {
    /// Coat alphas, the person's color over the open square.
    public static let currentAlpha: Double = 0.40
    public static let wordAlpha: Double = 0.10
    /// Below the word: the cross-reference mark exists only relative to your selection,
    /// so it speaks the selection's color, quieter than the word you are on, and with no
    /// outline, which is what tells the two apart.
    public static let crossReferenceAlpha: Double = 0.07

    /// Rim widths in screen points, held constant across zoom (`units`).
    public static let cursorRimPoints: CGFloat = 2.5
    public static let wordRimPoints: CGFloat = 1.25
    public static let teammateRimPoints: CGFloat = 1.5
    public static let teammateWordRimPoints: CGFloat = 0.5

    /// The non-text contrast floor every rim clears against the paper it meets
    /// (WCAG 1.4.11; GridGround.rim).
    public static let rimFloor: Double = 3

    /// Points to module units at the camera's scale, so a 2 pt rim draws 2 pt at any
    /// zoom. Capped at an eighth of the cell so a far zoom-out never lets a rim swallow
    /// its square.
    public static func units(points: CGFloat, scale: CGFloat) -> CGFloat {
        min(points / max(scale, .leastNonzeroMagnitude), GridModule.unit / 8)
    }
}
