// The clue slot's type (design/solve/UX.md, Home Row): the slot's frame is constant per
// device class and text size, so a long clue changes the TYPE, never the frame. Large
// phones hold three lines at the clue size and never step; compact and standard phones
// show two lines at the clue size and step once to the step size, three lines, for a
// longer clue; past that the tail fades. At the default text size the clue is 15 pt and
// the step 13; both follow the system text size through `SlotTypeScale`, clamped at AX1
// (design/solve/ACCESSIBILITY.md, A1). The step is chosen from real CoreText line counts
// at the slot's text width (ClueSlotMeasure), never from character counts. ClueSlotType
// is the pure choice over those counts.

import CoreGraphics
import CrossyCopy
import CoreText
import Foundation

#if canImport(UIKit)
    import UIKit
#elseif canImport(AppKit)
    import AppKit
#endif

public enum ClueSlotType {
    /// The slot's resting size: 15 pt medium, the clue bar's register.
    public static let regularSize: CGFloat = 15
    /// The one step down, for compact and standard phones.
    public static let smallSize: CGFloat = 13

    public struct Step: Hashable, Sendable {
        public let fontSize: CGFloat
        public let lineLimit: Int
        /// The clue does not fit even at this step: its last line fades at the tail.
        public let overflows: Bool

        public init(fontSize: CGFloat, lineLimit: Int, overflows: Bool) {
            self.fontSize = fontSize
            self.lineLimit = lineLimit
            self.overflows = overflows
        }
    }

    /// The step for a clue, from its measured line counts at the scale's clue and step
    /// sizes (both at the slot's text width and run-in indent). Where the two sizes meet
    /// (xSmall) the step changes no type: a longer clue simply takes the third line.
    public static func step(
        for deviceClass: SolveDeviceClass, scale: SlotTypeScale = .large,
        linesAtRegular: Int, linesAtSmall: Int
    ) -> Step {
        switch deviceClass {
        case .large:
            return Step(fontSize: scale.clue, lineLimit: 3, overflows: linesAtRegular > 3)
        case .compact, .standard:
            if linesAtRegular <= 2 {
                return Step(fontSize: scale.clue, lineLimit: 2, overflows: false)
            }
            return Step(fontSize: scale.step, lineLimit: 3, overflows: linesAtSmall > 3)
        }
    }

    /// The lines the slot actually shows for a clue at its step: the measured count at
    /// the step's size, capped by the step's limit.
    public static func shownLines(
        step: Step, scale: SlotTypeScale = .large, linesAtRegular: Int, linesAtSmall: Int
    ) -> Int {
        let measured = step.fontSize == scale.clue ? linesAtRegular : linesAtSmall
        return max(1, min(measured, step.lineLimit))
    }

    /// The open header's step (17.4): while the list is open the slot is its pinned
    /// header and shows the clue in full. Up to four lines at the clue size; a clue past
    /// that steps once to the step size, four lines; only past four lines at the step
    /// does the tail fade. The same on every device class (the header may grow, the slot
    /// may not). The header is the slot, so it wears the slot's clamped type.
    public static let openLineLimit = 4

    public static func openStep(
        scale: SlotTypeScale = .large, linesAtRegular: Int, linesAtSmall: Int
    ) -> Step {
        if linesAtRegular <= openLineLimit {
            return Step(fontSize: scale.clue, lineLimit: openLineLimit, overflows: false)
        }
        return Step(
            fontSize: scale.step, lineLimit: openLineLimit,
            overflows: linesAtSmall > openLineLimit)
    }

    /// The air above and below the open header's lines.
    public static let openHeaderPadding: CGFloat = 12

    /// The open header's height: the slot's own when the clue fits it, otherwise the
    /// clue's lines plus the header's air. It only ever grows downward, into the
    /// list's area; the slot's top edge never moves.
    public static func openHeaderHeight(
        restHeight: CGFloat, lineHeight: CGFloat, lines: Int
    ) -> CGFloat {
        max(restHeight, lineHeight * CGFloat(max(1, lines)) + openHeaderPadding * 2)
    }

    /// The text block's top inset: the shown lines centred in the slot's constant
    /// height, so a one-word clue sits in the middle and a full slot fills it evenly.
    /// The frame never changes; only the words find their centre.
    public static func topInset(slotHeight: CGFloat, lineHeight: CGFloat, lines: Int) -> CGFloat {
        max(0, (slotHeight - lineHeight * CGFloat(max(1, lines))) / 2)
    }
}

/// Real text measurement for the slot, through CoreText (available to the app and to
/// the macOS test host alike). The font is the system face at medium weight, the
/// slot's own dress.
public enum ClueSlotMeasure {
    /// The label's dress (the clue tag, `16A`): 12 pt semibold with a touch of tracking
    /// (DESIGN.md §6), tabular digits.
    public static let labelSize: CGFloat = 12
    public static let labelTracking: CGFloat = 0.8
    /// Air between the label column and the clue's first glyph.
    public static let labelGap: CGFloat = 7

    /// The slot's tracking at a size: SF Pro's published text tracking (13 pt: -0.08,
    /// 15 pt: -0.23, through 25 pt: +0.07, the slot's largest), applied by hand to BOTH
    /// the measure and the drawn text. The slot draws with the very CTFont the measure
    /// uses, and SwiftUI's automatic size-specific tracking does not reach an explicit
    /// CTFont, so this keeps the type as tight as the system's while the two stay one
    /// layout by construction.
    public static func tracking(fontSize: CGFloat) -> CGFloat {
        let published: [CGFloat] = [
            // 12 through 25 pt
            0, -0.08, -0.15, -0.23, -0.31, -0.43, -0.44, -0.45, -0.45, -0.36, -0.26, -0.17,
            -0.07, 0.07,
        ]
        let index = Int(fontSize.rounded()) - 12
        return published[min(max(index, 0), published.count - 1)]
    }

    static func font(size: CGFloat, semibold: Bool = false) -> CTFont {
        #if canImport(UIKit)
            return UIFont.monospacedDigitSystemFont(
                ofSize: size, weight: semibold ? .semibold : .medium) as CTFont
        #elseif canImport(AppKit)
            return NSFont.monospacedDigitSystemFont(
                ofSize: size, weight: semibold ? .semibold : .medium) as CTFont
        #endif
    }

    /// Lines `text` takes at `fontSize` in a column `width` wide whose first line
    /// starts `firstLineIndent` in (the run-in label's column). At least one.
    public static func lineCount(
        _ text: String, fontSize: CGFloat, width: CGFloat, firstLineIndent: CGFloat
    ) -> Int {
        guard !text.isEmpty, width > 0 else { return 1 }
        var indent = max(0, firstLineIndent)
        let style = withUnsafeBytes(of: &indent) { bytes in
            var setting = CTParagraphStyleSetting(
                spec: .firstLineHeadIndent, valueSize: MemoryLayout<CGFloat>.size,
                value: bytes.baseAddress!)
            return CTParagraphStyleCreate(&setting, 1)
        }
        let attributes: [NSAttributedString.Key: Any] = [
            NSAttributedString.Key(kCTFontAttributeName as String): font(size: fontSize),
            NSAttributedString.Key(kCTKernAttributeName as String): tracking(fontSize: fontSize),
            NSAttributedString.Key(kCTParagraphStyleAttributeName as String): style,
        ]
        let string = NSAttributedString(string: text, attributes: attributes)
        let setter = CTFramesetterCreateWithAttributedString(string)
        let path = CGPath(
            rect: CGRect(x: 0, y: 0, width: width, height: 100_000), transform: nil)
        let frame = CTFramesetterCreateFrame(setter, CFRange(location: 0, length: 0), path, nil)
        return max(1, CFArrayGetCount(CTFrameGetLines(frame)))
    }

    /// One line's height at `fontSize`: ascent, descent and leading, the line box
    /// SwiftUI's Text lays the slot's lines on.
    public static func lineHeight(fontSize: CGFloat) -> CGFloat {
        let font = font(size: fontSize)
        return ceil(CTFontGetAscent(font) + CTFontGetDescent(font) + CTFontGetLeading(font))
    }

    /// A label's drawn width in the label's dress.
    public static func labelWidth(_ label: String, size: CGFloat = labelSize) -> CGFloat {
        guard !label.isEmpty else { return 0 }
        let attributes: [NSAttributedString.Key: Any] = [
            NSAttributedString.Key(kCTFontAttributeName as String): font(
                size: size, semibold: true),
            NSAttributedString.Key(kCTKernAttributeName as String): labelTracking,
        ]
        let line = CTLineCreateWithAttributedString(
            NSAttributedString(string: label, attributes: attributes))
        return ceil(CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil)))
    }

    /// The run-in label column for a puzzle: wide enough for its widest tag (digits are
    /// tabular, so the most digits in either direction, measured through solve.clueTag so a
    /// translated tag still fits), plus the gap, at the scale's tag size. Fixed for the
    /// puzzle's life at one text size, so the clue's first glyph has one screen position.
    public static func labelColumn(maxClueNumber: Int, scale: SlotTypeScale = .large) -> CGFloat {
        let widest = Int(String(repeating: "8", count: String(max(1, maxClueNumber)).count))!
        return CopyDirection.allCases
            .map { direction in
                labelWidth(
                    Copy.solve.clueTag(number: widest, direction: direction.rawValue),
                    size: scale.tag)
            }
            .max()! + scale.labelGap
    }
}
