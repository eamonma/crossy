// Key deck geometry (ID-4; apps/ios/DESIGN.md §4). The horizontal numbers are the
// SP-i2 rig's, the deck the owner confirmed on hardware: spacing 6, corner radius 10,
// specials at one and a half letter units. I2b adds the rebus key (EXPERIENCE.md
// baseline rebus entry) opposite backspace, which keeps the third row full width.
// Home Row (design/solve/UX.md, owner ruling 2026-12-05) adds the fourth row, the verb
// row in the system keyboard's space-bar position, and moves the vertical numbers to
// the device class (SolveClassMetrics): key heights 44, 50, 53 supersede the single
// 53 pt key the owner ruled on device 2026-07-10. Pure math so the layout is testable
// without a view; the material (glass on iOS 26+, one blur material below, DESIGN.md
// §4) is KeyDeck's business.

import CoreGraphics
import CrossyCopy

/// One deck key. Letters are the deck's alphabet; `rebus` opens a rebus entry and, while
/// one is open, is Done (design/solve/REBUS.md R1, R12); `backspace` is the vectored
/// step-back.
public enum DeckKey: Hashable, Sendable {
    case letter(Character)
    case backspace
    case rebus
}

/// What a deck key wears: its letter, a system symbol, or a printed legend. Pure, so the
/// Rebus key's two faces are pinned (R1: the legend at rest, R12: a check mark, Done, while
/// an entry is open).
public enum DeckKeyFace: Equatable, Sendable {
    case letter(Character)
    case symbol(String)
    case legend(String)

    public static func of(_ key: DeckKey, rebusOpen: Bool) -> DeckKeyFace {
        switch key {
        case .letter(let character): return .letter(character)
        case .backspace: return .symbol("delete.left")
        case .rebus: return rebusOpen ? .symbol("checkmark") : .legend(Copy.solve.rebus.legend)
        }
    }
}

/// One verb-row key (design/solve/UX.md), left to right: the reaction key at the
/// system's emoji-key position, previous clue, the direction bar in the space bar's
/// place, next clue, and the pencil key at the row's trailing end (D33), under backspace.
public enum VerbKey: Hashable, Sendable {
    case react
    case previousClue
    case direction
    case nextClue
    case pencil
}

public enum DeckLayout {
    /// The three letter rows, QWERTY order (the SP-i2 rig's rows).
    public static let letterRows: [String] = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"]

    /// The verb row, left to right.
    public static let verbKeys: [VerbKey] = [.react, .previousClue, .direction, .nextClue, .pencil]

    public static let keySpacing: CGFloat = 6
    public static let keyCornerRadius: CGFloat = 10
    /// Special keys (rebus, backspace) span one and a half letter units plus the
    /// half spacing that a letter-and-a-half would have enclosed.
    public static let specialKeyRatio: CGFloat = 1.5

    /// The letter unit: ten keys and nine gaps fill the deck width exactly.
    public static func keyWidth(deckWidth: CGFloat) -> CGFloat {
        (deckWidth - keySpacing * 9) / 10
    }

    /// A special key's width: 1.5 units plus half a spacing, the rig's backspace.
    /// With rebus leading and backspace trailing, the third row (2 specials, 7
    /// letters, 8 gaps) spans exactly the deck width; the layout tests pin this.
    public static func specialKeyWidth(deckWidth: CGFloat) -> CGFloat {
        keyWidth(deckWidth: deckWidth) * specialKeyRatio + keySpacing * 0.5
    }

    /// The reaction key's width: the specials' width, so it stacks under REBUS.
    public static func verbKeyWidth(deckWidth: CGFloat) -> CGFloat {
        specialKeyWidth(deckWidth: deckWidth)
    }

    /// Previous and next clue, as a multiple of the reaction key's width (owner,
    /// 2026-12-06: "make the left and right arrows wider, and shrink the space bar.
    /// Direction switching does not need to be this big."). The one number to change.
    public static let verbArrowRatio: CGFloat = 1.7

    /// Previous and next clue's width.
    public static func verbArrowWidth(deckWidth: CGFloat) -> CGFloat {
        verbKeyWidth(deckWidth: deckWidth) * verbArrowRatio
    }

    /// The pencil key's width (D33): the specials' width, so it stacks under backspace as
    /// the reaction key stacks under REBUS.
    public static func pencilKeyWidth(deckWidth: CGFloat) -> CGFloat {
        specialKeyWidth(deckWidth: deckWidth)
    }

    /// The direction bar takes what the reaction key, the two arrows, the pencil key and
    /// their gaps leave: the pencil key's width comes out of the bar (owner, 2026-12-06:
    /// "direction switching does not need to be this big").
    public static func directionBarWidth(deckWidth: CGFloat) -> CGFloat {
        max(
            0,
            deckWidth - verbKeyWidth(deckWidth: deckWidth)
                - verbArrowWidth(deckWidth: deckWidth) * 2
                - pencilKeyWidth(deckWidth: deckWidth) - keySpacing * 4)
    }

    /// Total deck height: three letter rows and the verb row on the class's pitch.
    public static func deckHeight(_ metrics: SolveClassMetrics) -> CGFloat {
        metrics.rowPitch * 3 + metrics.keyHeight
    }

    /// The three letter rows alone: KeyDeck's height. The verb row is drawn by the
    /// room's instrument layer with the reaction key (ReactionKeyFan, 17.1b).
    public static func letterRowsHeight(_ metrics: SolveClassMetrics) -> CGFloat {
        metrics.rowPitch * 2 + metrics.keyHeight
    }

    /// The keys of one row, specials included (row 2 is rebus + ZXCVBNM +
    /// backspace).
    public static func keys(row: Int) -> [DeckKey] {
        let letters = letterRows[row].map { DeckKey.letter($0) }
        guard row == letterRows.count - 1 else { return letters }
        return [.rebus] + letters + [.backspace]
    }

    /// The occupied width of one row at a deck width, for the centering the view
    /// applies to the middle row.
    public static func rowWidth(row: Int, deckWidth: CGFloat) -> CGFloat {
        let keys = keys(row: row)
        let widths = keys.map { width(of: $0, deckWidth: deckWidth) }
        return widths.reduce(0, +) + keySpacing * CGFloat(keys.count - 1)
    }

    /// One key's width: a letter unit, or the specials' (REBUS opposite delete and as wide,
    /// design/solve/REBUS.md R1).
    public static func width(of key: DeckKey, deckWidth: CGFloat) -> CGFloat {
        switch key {
        case .letter: return keyWidth(deckWidth: deckWidth)
        case .backspace, .rebus: return specialKeyWidth(deckWidth: deckWidth)
        }
    }
}
