// How the board marks you and your friends (owner ruling 2026-12-05, after #366 on
// device: "revert to the original, just with the accessibility mode as an optional
// setting. These board marks all look busy."). Two grammars, one draw pass:
//
// - Tint, the default: the pre-#366 board. Your cursor is your color at 0.32, your word
//   at 0.14, a friend's square their color at 0.12 under their arrow and corner puck. No
//   strokes anywhere.
// - Outlined, the optional mode and the board under iOS Increase Contrast: #366
//   unchanged. Your cursor a 0.40 coat plus a 2.5 pt rim, your word a 0.10 coat plus one
//   1.25 pt outline, a friend's cursor a 1.5 pt ring with no coat, their word a 0.5 pt
//   hairline. Rims clear 3:1 (GridGround.rim).
//
// The screen resolves the style (`effective`) and hands it to the grid as plain data;
// the draw pass asks it for coats and rims and decides nothing itself.

import CoreGraphics
import CrossyDesign

public enum BoardMarkStyle: String, CaseIterable, Sendable, Equatable {
    case tint
    case outlined

    /// The style the board draws: outlined when the person turned it on (the Solving
    /// page's Board switch, per device) or when iOS Increase Contrast is on, which is the
    /// system asking for exactly this. Tint otherwise.
    public static func effective(
        prefersOutlined: Bool, systemIncreasedContrast: Bool
    ) -> BoardMarkStyle {
        prefersOutlined || systemIncreasedContrast ? .outlined : .tint
    }

    // MARK: Coats (a person's color over the open square)

    /// Your cursor's coat.
    public var cursorAlpha: Double {
        switch self {
        case .tint: return 0.32
        case .outlined: return 0.40
        }
    }

    /// Your word's coat.
    public var wordAlpha: Double {
        switch self {
        case .tint: return 0.14
        case .outlined: return 0.10
        }
    }

    /// A friend's square: a faint coat of their color under the tint, none when outlined
    /// (their ring marks the square instead).
    public var teammateAlpha: Double {
        switch self {
        case .tint: return 0.12
        case .outlined: return 0
        }
    }

    /// The cross-reference mark, the same in both: it exists only relative to your
    /// selection, so it speaks the selection's color, quieter than the word you are on.
    public var crossReferenceAlpha: Double { 0.07 }

    // MARK: Rims

    /// The strokes this style lays over the lattice, in paint order. None for tint.
    /// Outlined: friends' words first, so your own marks land on top where words cross;
    /// your word; a friend's cursor ring after your word, so a friend inside your word
    /// still closes their ring; your cursor last. One rect per run (GridOutline), so the
    /// pass costs the same on a 25x25 as on a mini. Widths are screen points converted at
    /// the camera's `scale`.
    public func rims(_ frame: GridFrame, scale: CGFloat) -> [BoardRim] {
        guard self == .outlined else { return [] }
        let (rows, cols) = (frame.puzzle.rows, frame.puzzle.cols)
        var rims: [BoardRim] = []
        func add(
            _ cells: Set<Int>, _ color: RGBColor, points: CGFloat, inset: CGFloat = 0
        ) {
            let width = BoardPaint.units(points: points, scale: scale)
            guard
                let rect = GridOutline.rect(
                    around: cells, rows: rows, cols: cols, lineWidth: width, inset: inset)
            else { return }
            rims.append(BoardRim(rect: rect, color: color, width: width))
        }
        for word in frame.teammateWords where word.cells.count > 1 {
            add(word.cells, word.rim, points: BoardPaint.teammateWordRimPoints)
        }
        if frame.activeWord.count > 1 {
            add(frame.activeWord, frame.cursorRim, points: BoardPaint.wordRimPoints)
        }
        // One ring per square, the first friend by userId (the presence order); one
        // sharing your square nests inside your rim so both read.
        var ringed = Set<Int>()
        let cursorWidth = BoardPaint.units(points: BoardPaint.cursorRimPoints, scale: scale)
        for word in frame.teammateWords where ringed.insert(word.cursor).inserted {
            add(
                [word.cursor], word.rim, points: BoardPaint.teammateRimPoints,
                inset: word.cursor == frame.selection?.cell ? cursorWidth : 0)
        }
        if let selection = frame.selection {
            add([selection.cell], frame.cursorRim, points: BoardPaint.cursorRimPoints)
        }
        return rims
    }
}

/// One stroke on the board: a rect in module units, its color, its width in module
/// units.
public struct BoardRim: Equatable, Sendable {
    public let rect: CGRect
    public let color: RGBColor
    public let width: CGFloat
}
