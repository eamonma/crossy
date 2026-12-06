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

    /// The open header's step (a7, the reader): every line of the clue at the reader's
    /// clue size, never stepped and never faded. `lines` is the measured count at that
    /// size. The step keys the crossfade between the slot at rest and the reader.
    public static func readerStep(scale: SlotTypeScale, lines: Int) -> Step {
        Step(fontSize: scale.clue, lineLimit: max(1, lines), overflows: false)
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

/// The reader (design/solve/ACCESSIBILITY.md, "full size on demand"; a7): while the clue
/// list is open, its pinned header shows the current clue at the full requested text
/// size, uncapped by the slot's AX1 clamp. It is one element: the slot's own header grown
/// downward from the slot's top edge, never a second copy of the clue above the list.
///
/// Two regions share the open panel and never share a point: the reader above, the list
/// below, a hairline between them in clear air (the reader's own air above it, half the
/// list gap below it, both growing with the type). The reader grows to fit the clue until
/// the list would keep fewer than `minimumListRows` rows at its own type; past that its
/// lines scroll in a window of WHOLE lines, so at rest it ends on a line, not mid-glyph.
/// The list's frame never changes.
public enum ClueReader {
    /// The list always keeps this many one-line rows at its own type below the reader.
    public static let minimumListRows = 2
    /// A list row's vertical padding, above and below its text (ClueChrome's rows).
    public static let rowPadding: CGFloat = 8

    public struct Header: Equatable, Sendable {
        /// The reader's region, from the slot's top edge down.
        public let height: CGFloat
        /// The clue has more lines than the window: they scroll inside it.
        public let scrolls: Bool
        /// The whole lines the window shows, and the window's height.
        public let visibleLines: Int
        public let window: CGFloat
        /// The clear air above and below the window inside the reader's region.
        public let air: CGFloat
        /// The clear space between the reader's region and the list's.
        public let listGap: CGFloat

        /// The hairline, in the clear space between the regions.
        public var hairline: CGFloat { height + listGap / 2 }
        /// Where the list's region starts.
        public var listTop: CGFloat { height + listGap }
    }

    /// The air around the reader's lines: a fifth of a line, never under today's 12 pt.
    /// The space at the hairline grows mostly through `listGap`; a larger air here would
    /// cost the 375 pt phone's reader its second line at AX5.
    public static func air(lineHeight: CGFloat) -> CGFloat {
        max(ClueSlotType.openHeaderPadding, (lineHeight * 0.2).rounded())
    }

    /// The space under the reader, the hairline in its middle: 4 pt at Large, growing with
    /// the list's type.
    public static func listGap(rowLine: CGFloat) -> CGFloat {
        max(4, (rowLine * 0.15).rounded())
    }

    /// One list row of a single line at its own type.
    public static func rowHeight(rowLine: CGFloat) -> CGFloat {
        rowLine + rowPadding * 2
    }

    /// The reader's region: the slot's own height when the clue fits it, the clue's lines
    /// plus air when the list keeps its rows, otherwise a scrolling window of the whole
    /// lines that leave the list its rows (never fewer than one line).
    public static func header(
        restHeight: CGFloat, panelHeight: CGFloat, lineHeight: CGFloat, lines: Int,
        listRowLine: CGFloat
    ) -> Header {
        let air = air(lineHeight: lineHeight)
        let gap = listGap(rowLine: listRowLine)
        let lines = max(1, lines)
        let content = lineHeight * CGFloat(lines) + air * 2
        let room = max(
            restHeight,
            panelHeight - gap - CGFloat(minimumListRows) * rowHeight(rowLine: listRowLine))
        if content <= room {
            return Header(
                height: max(restHeight, content), scrolls: false, visibleLines: lines,
                window: lineHeight * CGFloat(lines), air: air, listGap: gap)
        }
        let visible = max(1, Int(((room - air * 2) / lineHeight).rounded(.down)))
        let window = lineHeight * CGFloat(visible)
        return Header(
            height: max(restHeight, window + air * 2), scrolls: true, visibleLines: visible,
            window: window, air: air, listGap: gap)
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

    /// The system face's own size-specific tracking: the normal track of SF's `trak`
    /// table (sizes in points, values in font units of a 2048 em), pinned so the host
    /// and the phone compute the same numbers. A host test reads the table out of the
    /// font and fails if the face ever changes it.
    static let trackSizes: [CGFloat] = [
        6, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 22, 24, 28, 32, 36, 50, 64, 80, 100, 138,
    ]
    static let trackUnits: [CGFloat] = [
        82, 38, 24, 12, 0, -12, -22, -32, -40, -52, -46, -24, 6, 28, 26, 21, 14, 7, 0, 0, 0,
    ]

    /// The slot's tracking at a size, applied by hand to BOTH the measure and the drawn
    /// text: the track table interpolated between its sizes, as the font does, rounded
    /// to a hundredth of a point (13 pt: -0.08, 15 pt: -0.23, 25 pt: +0.14). The slot
    /// draws with the very CTFont the measure uses, and SwiftUI's automatic
    /// size-specific tracking does not reach an explicit CTFont, so this keeps the type
    /// as tight as the system's while the two stay one layout by construction.
    public static func tracking(fontSize: CGFloat) -> CGFloat {
        let sizes = trackSizes
        let units: CGFloat
        if fontSize <= sizes[0] {
            units = trackUnits[0]
        } else if let upper = sizes.firstIndex(where: { $0 >= fontSize }) {
            let lower = upper - 1
            let t = (fontSize - sizes[lower]) / (sizes[upper] - sizes[lower])
            units = trackUnits[lower] + (trackUnits[upper] - trackUnits[lower]) * t
        } else {
            units = trackUnits[trackUnits.count - 1]
        }
        return (units / 2048 * fontSize * 100).rounded() / 100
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
    /// tabular, so the most digits in either direction), plus the gap, at the scale's tag
    /// size. Fixed for the puzzle's life at one text size, so the clue's first glyph has
    /// one screen position.
    public static func labelColumn(maxClueNumber: Int, scale: SlotTypeScale = .large) -> CGFloat {
        let digits = String(repeating: "8", count: String(max(1, maxClueNumber)).count)
        return max(
            labelWidth(digits + "A", size: scale.tag), labelWidth(digits + "D", size: scale.tag))
            + scale.labelGap
    }
}
