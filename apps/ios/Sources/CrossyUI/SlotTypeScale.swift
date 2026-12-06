// The clue slot's type at the system text size (design/solve/ACCESSIBILITY.md, "The
// sizes"; rule A1). The slot maps onto the system's own text styles: the clue on
// Subheadline (15 at Large), its step on Footnote (13), the tag on Caption 1 (12), the
// rebus entry on Body (17). The table is Apple's published scale, pinned here so the
// macOS test host computes the same numbers as a phone, and so the layout function stays
// pure: it takes the text size as data and never reads a font.
//
// In the slot, sizes past AX1 render at AX1 (`clamp`): the in-place clue holds three
// lines at AX1, and the full size lives in the clue list's reader. Line heights are the
// slot's own face measured (ascent plus descent plus leading, ceiled, exactly as
// `ClueSlotMeasure.lineHeight` does); a host test keeps the pinned values and the
// measure in agreement.

import CoreGraphics

/// The twelve system text sizes, smallest first. The setting, never content: the slot
/// stays constant across clues at any one size.
public enum SlotTextSize: Int, CaseIterable, Comparable, Sendable {
    case xSmall, small, medium, large, xLarge, xxLarge, xxxLarge
    case accessibility1, accessibility2, accessibility3, accessibility4, accessibility5

    public static func < (lhs: SlotTextSize, rhs: SlotTextSize) -> Bool {
        lhs.rawValue < rhs.rawValue
    }
}

public struct SlotTypeScale: Equatable, Hashable, Sendable {
    /// Where the in-place slot stops growing: the first accessibility size. The owner's
    /// open question (ACCESSIBILITY.md, "Open questions" 1) is answered by this one
    /// constant; xxxLarge is the alternative.
    public static let clamp: SlotTextSize = .accessibility1

    /// The clue at rest (Subheadline).
    public let clue: CGFloat
    /// The clue's one step down on compact and standard phones (Footnote).
    public let step: CGFloat
    /// The run-in tag, `16A` (Caption 1).
    public let tag: CGFloat
    /// The rebus entry composing in the slot (Body).
    public let rebus: CGFloat
    /// One line at the clue size and at the step size, in the slot's own face.
    public let clueLine: CGFloat
    public let stepLine: CGFloat

    /// The slot's type at a text size, clamped at `clamp`.
    public init(_ size: SlotTextSize) {
        self = Self.published(min(size, Self.clamp))
    }

    private init(
        clue: CGFloat, step: CGFloat, tag: CGFloat, rebus: CGFloat,
        clueLine: CGFloat, stepLine: CGFloat
    ) {
        self.clue = clue
        self.step = step
        self.tag = tag
        self.rebus = rebus
        self.clueLine = clueLine
        self.stepLine = stepLine
    }

    /// Today's slot, the system default.
    public static let large = SlotTypeScale(.large)

    /// The reader's type (a7): the full requested size, never clamped. The clue list's
    /// open header shows the current clue at this size; up to AX1 it is the slot's.
    public static func reader(_ size: SlotTextSize) -> SlotTypeScale {
        published(size)
    }

    /// Air between the label column and the clue's first glyph: 7 pt at Large, growing
    /// with the tag so the run-in keeps its proportion.
    public var labelGap: CGFloat { (7 * tag / 12).rounded() }

    /// Apple's published sizes, unclamped. Line heights exist only where the slot can
    /// show the size (xSmall to AX1); past that they are the slot face's measure at the
    /// size, which the reader (a7) does not use (it lays out with the system's text).
    public static func published(_ size: SlotTextSize) -> SlotTypeScale {
        let i = size.rawValue
        let clue: [CGFloat] = [12, 13, 14, 15, 17, 19, 21, 25, 30, 36, 42, 49]
        let step: [CGFloat] = [12, 12, 12, 13, 15, 17, 19, 23, 27, 33, 38, 44]
        let tag: [CGFloat] = [11, 11, 11, 12, 14, 16, 18, 22, 26, 32, 37, 43]
        let rebus: [CGFloat] = [14, 15, 16, 17, 19, 21, 23, 28, 33, 40, 47, 53]
        // Ceiled ascent + descent + leading of the medium system face, as measured.
        let clueLine: [CGFloat] = [15, 16, 17, 18, 21, 23, 25, 30, 36, 43, 50, 58]
        let stepLine: [CGFloat] = [15, 15, 15, 16, 18, 21, 23, 28, 32, 39, 45, 52]
        return SlotTypeScale(
            clue: clue[i], step: step[i], tag: tag[i], rebus: rebus[i],
            clueLine: clueLine[i], stepLine: stepLine[i])
    }
}

/// The clue list's type at the system text size (a7): it scales fully, with no clamp,
/// because the list scrolls and nothing in it is budgeted. Section headers sit on
/// Caption 2 (11 at Large), clue numbers on Footnote (13), and the clue text one point
/// under Subheadline (14 at Large, as the rows have always been). The number column
/// widens with the numbers' type.
public struct ClueListTypeScale: Equatable, Hashable, Sendable {
    public let row: CGFloat
    public let number: CGFloat
    public let header: CGFloat

    public init(_ size: SlotTextSize) {
        // Subheadline and Footnote are the slot's clue and step, unclamped.
        let styles = SlotTypeScale.published(size)
        let caption2: [CGFloat] = [11, 11, 11, 11, 13, 15, 17, 20, 24, 29, 34, 40]
        row = styles.clue - 1
        number = styles.step
        header = caption2[size.rawValue]
    }

    /// Today's list, the system default.
    public static let large = ClueListTypeScale(.large)

    /// The right-aligned number column: 26 pt at 13 pt numbers, in proportion.
    public var numberColumn: CGFloat { (26 * number / 13).rounded() }

    /// One line of row text, measured in the system face (17 pt at Large).
    public var rowLine: CGFloat { ClueSlotMeasure.lineHeight(fontSize: row) }

    /// The current clue's row while the reader above shows it in full. At Large and
    /// below it reads in full, as 17.4 shipped it; from xLarge the reader's copy costs
    /// real space, so the row only marks the place, on one line.
    public var currentRowLineLimit: Int? { row > ClueListTypeScale.large.row ? 1 : nil }
}

#if canImport(SwiftUI)
    import SwiftUI

    extension SlotTextSize {
        /// The environment's setting, one to one.
        public init(_ size: DynamicTypeSize) {
            switch size {
            case .xSmall: self = .xSmall
            case .small: self = .small
            case .medium: self = .medium
            case .large: self = .large
            case .xLarge: self = .xLarge
            case .xxLarge: self = .xxLarge
            case .xxxLarge: self = .xxxLarge
            case .accessibility1: self = .accessibility1
            case .accessibility2: self = .accessibility2
            case .accessibility3: self = .accessibility3
            case .accessibility4: self = .accessibility4
            case .accessibility5: self = .accessibility5
            @unknown default: self = .large
            }
        }
    }
#endif
