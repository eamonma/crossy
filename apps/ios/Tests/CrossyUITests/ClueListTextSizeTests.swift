import CoreText
import XCTest

@testable import CrossyUI

// a7, the reader and the clue list at text size (design/solve/ACCESSIBILITY.md, A1; "full
// size on demand"). The list's rows, numbers and section headers follow the system text
// size through one pinned table, unclamped (the list scrolls; nothing is budgeted). The
// open list's pinned header IS the reader: the current clue at the full requested size,
// uncapped by the slot's AX1 clamp. It grows downward from the slot and, past what the
// panel can give while the list keeps two rows at its own type, scrolls in a window of
// whole lines. Clear air sits on both sides of the hairline between the two regions. At
// Large every value is today's.

final class ClueListTextSizeTests: XCTestCase {
    private let sizes = SlotTextSize.allCases

    // MARK: - The list's type

    func test_listType_publishedTable_unclamped_A1() {
        let row: [CGFloat] = [11, 12, 13, 14, 16, 18, 20, 24, 29, 35, 41, 48]
        let number: [CGFloat] = [12, 12, 12, 13, 15, 17, 19, 23, 27, 33, 38, 44]
        let header: [CGFloat] = [11, 11, 11, 11, 13, 15, 17, 20, 24, 29, 34, 40]
        for (index, size) in sizes.enumerated() {
            let type = ClueListTypeScale(size)
            XCTAssertEqual(type.row, row[index], "\(size) row")
            XCTAssertEqual(type.number, number[index], "\(size) number")
            XCTAssertEqual(type.header, header[index], "\(size) header")
        }
        XCTAssertNotEqual(ClueListTypeScale(.accessibility5), ClueListTypeScale(.accessibility1))
    }

    /// At Large the list is today's: rows 14 pt, numbers 13 pt in a 26 pt column,
    /// section headers 11 pt.
    func test_listType_atLarge_isTodays_A1() {
        let large = ClueListTypeScale(.large)
        XCTAssertEqual(large, ClueListTypeScale.large)
        XCTAssertEqual(large.row, 14)
        XCTAssertEqual(large.number, 13)
        XCTAssertEqual(large.header, 11)
        XCTAssertEqual(large.numberColumn, 26)
    }

    /// The number column widens with the type and always holds a three-digit number.
    func test_numberColumn_widensWithTheType_andHoldsThreeDigits_A1() {
        var previous: CGFloat = 0
        for size in sizes {
            let type = ClueListTypeScale(size)
            XCTAssertGreaterThanOrEqual(type.numberColumn, previous, "\(size)")
            previous = type.numberColumn
            let font = ClueSlotMeasure.font(size: type.number, semibold: true)
            let line = CTLineCreateWithAttributedString(
                NSAttributedString(
                    string: "888",
                    attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font]))
            let width = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
            XCTAssertLessThanOrEqual(width, type.numberColumn, "\(size)")
        }
    }

    // MARK: - The reader's type

    /// The reader is the full size on demand: the published scale, never the clamp.
    func test_readerType_isUnclamped_A1() {
        XCTAssertEqual(SlotTypeScale.reader(.accessibility5).clue, 49)
        XCTAssertEqual(SlotTypeScale.reader(.accessibility5).tag, 43)
        XCTAssertEqual(SlotTypeScale(.accessibility5).clue, 25, "the slot stays clamped")
        for size in sizes where size <= SlotTypeScale.clamp {
            XCTAssertEqual(SlotTypeScale.reader(size), SlotTypeScale(size), "\(size)")
        }
    }

    // MARK: - The current row as a bookmark

    /// At Large and below the current row reads in full, as 17.4 shipped it; from xLarge
    /// the reader above already shows the clue at a size that costs real space, so the
    /// row only marks the place, on one line.
    func test_currentRow_isABookmarkOnlyFromXLarge_A1() {
        for size in sizes {
            XCTAssertEqual(
                ClueListTypeScale(size).currentRowLineLimit, size > .large ? 1 : nil, "\(size)")
        }
    }

    // MARK: - The reader's frame (pure)

    /// The air around the reader's lines and the gap under the hairline grow with the
    /// type: today's 12 pt of air at Large, more at accessibility sizes; never zero.
    func test_airAndGap_scaleWithTheType_A1() {
        XCTAssertEqual(ClueReader.air(lineHeight: 18), ClueSlotType.openHeaderPadding)
        // A fifth of a line, never under today's 12 pt: AX5's 58 pt line keeps 12, so the
        // 375 pt phone's reader still holds two whole lines above two list rows.
        XCTAssertEqual(ClueReader.air(lineHeight: 58), 12)
        XCTAssertEqual(ClueReader.air(lineHeight: 80), 16)
        XCTAssertEqual(ClueReader.listGap(rowLine: 17), 4)
        XCTAssertEqual(ClueReader.listGap(rowLine: 57), 9)
        var previous: CGFloat = 0
        for size in sizes {
            let air = ClueReader.air(lineHeight: SlotTypeScale.reader(size).clueLine)
            XCTAssertGreaterThanOrEqual(air, previous, "\(size)")
            previous = air
        }
    }

    private func header(
        rest: CGFloat, panel: CGFloat, line: CGFloat, lines: Int, rowLine: CGFloat = 17
    ) -> ClueReader.Header {
        ClueReader.header(
            restHeight: rest, panelHeight: panel, lineHeight: line, lines: lines,
            listRowLine: rowLine)
    }

    /// Never shorter than the slot; the clue's lines plus the header's air when they
    /// fit, exactly today's open header for a clue of four lines or fewer at Large.
    func test_reader_growsOnlyWhenTheClueNeedsIt_A1() {
        let short = header(rest: 62, panel: 309, line: 18, lines: 2)
        XCTAssertEqual(short.height, 62)
        XCTAssertFalse(short.scrolls)
        for lines in 1...4 {
            XCTAssertEqual(
                header(rest: 62, panel: 309, line: 18, lines: lines).height,
                ClueSlotType.openHeaderHeight(restHeight: 62, lineHeight: 18, lines: lines))
        }
    }

    /// Past what the panel can give, the reader scrolls in a window of WHOLE lines with
    /// its air above and below, and the list keeps at least two rows at its own type.
    func test_reader_scrollsInWholeLines_andTheListKeepsTwoRows_A1() {
        let rowLine: CGFloat = 57
        let h = header(rest: 94, panel: 304, line: 58, lines: 13, rowLine: rowLine)
        XCTAssertTrue(h.scrolls)
        XCTAssertEqual(h.visibleLines, 2)
        XCTAssertEqual(h.window, 2 * 58)
        XCTAssertEqual(h.height, 2 * 58 + 2 * h.air)
        let rows = (304 - h.listTop) / ClueReader.rowHeight(rowLine: rowLine)
        XCTAssertGreaterThanOrEqual(rows, CGFloat(ClueReader.minimumListRows))
        // A point taller on the phone's own metrics still leaves two whole lines.
        XCTAssertEqual(header(rest: 94, panel: 304, line: 59, lines: 13, rowLine: 58).visibleLines, 2)
    }

    /// The hairline sits in clear air: below the reader's last line by its air, above the
    /// list's top by half the gap. The two regions never share a point.
    func test_hairline_sitsInClearAirBetweenTheRegions_A1() {
        for lines in [1, 3, 13] {
            let h = header(rest: 94, panel: 304, line: 58, lines: lines, rowLine: 57)
            let lastLineBottom = (h.height - h.window) / 2 + h.window
            XCTAssertGreaterThanOrEqual(h.hairline - lastLineBottom, h.air - 0.001, "\(lines)")
            XCTAssertGreaterThan(h.listTop, h.hairline, "\(lines)")
            XCTAssertEqual(h.listTop - h.height, h.listGap)
        }
    }

    /// L4 and the list's window at every size on every reference device: the reader
    /// never leaves the open browser's frame or starts above the slot, its window is
    /// whole lines, and the list keeps two one-line rows at its own type wherever the
    /// reader still has a line of its own.
    func test_reader_staysInsideTheBrowser_andLeavesTheListTwoRows_A1_L4() {
        let devices: [(CGSize, SolveSafeArea)] = [
            (CGSize(width: 375, height: 667), SolveSafeArea(top: 64, bottom: 0)),
            (CGSize(width: 390, height: 844), SolveSafeArea(top: 101, bottom: 34)),
            (CGSize(width: 402, height: 874), SolveSafeArea(top: 116, bottom: 34)),
            (CGSize(width: 393, height: 852), SolveSafeArea(top: 113, bottom: 34)),
            (CGSize(width: 430, height: 932), SolveSafeArea(top: 113, bottom: 34)),
            (CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
        ]
        for (screen, safeArea) in devices {
            for size in sizes {
                let l = SolveLayout.make(screen: screen, safeArea: safeArea, textSize: size)
                let panel = l.clueBrowserFrame.height
                let line = SlotTypeScale.reader(size).clueLine
                let rowLine = ClueListTypeScale(size).rowLine
                for lines in [1, 4, 40] {
                    let h = ClueReader.header(
                        restHeight: l.clueSlot.height, panelHeight: panel, lineHeight: line,
                        lines: lines, listRowLine: rowLine)
                    let tag = "\(screen) \(size) \(lines)"
                    XCTAssertGreaterThanOrEqual(h.height, l.clueSlot.height, tag)
                    XCTAssertLessThan(h.listTop, panel, tag)
                    XCTAssertEqual(
                        h.window, CGFloat(h.visibleLines) * line, accuracy: 0.001, tag)
                    let rows = (panel - h.listTop) / ClueReader.rowHeight(rowLine: rowLine)
                    XCTAssertGreaterThanOrEqual(
                        rows, CGFloat(ClueReader.minimumListRows) - 0.001, tag)
                }
            }
        }
    }

    // MARK: - Real clues

    private let short = "Sprint"
    private let long150 =
        "Classic 1967 film whose title character, a recent college graduate, drifts through a "
        + "summer of pool floats and an awkward affair before a wedding run."

    private func readerLines(_ text: String, size: SlotTextSize, slotWidth: CGFloat) -> Int {
        let type = SlotTypeScale.reader(size)
        return ClueSlotMeasure.lineCount(
            text, fontSize: type.clue, width: slotWidth - 32,
            firstLineIndent: ClueSlotMeasure.labelColumn(maxClueNumber: 77, scale: type))
    }

    private func readerHeader(
        _ text: String, size: SlotTextSize, screen: CGSize, safeArea: SolveSafeArea
    ) -> ClueReader.Header {
        let l = SolveLayout.make(screen: screen, safeArea: safeArea, textSize: size)
        return ClueReader.header(
            restHeight: l.clueSlot.height, panelHeight: l.clueBrowserFrame.height,
            lineHeight: SlotTypeScale.reader(size).clueLine,
            lines: readerLines(text, size: size, slotWidth: l.clueSlot.width),
            listRowLine: ClueListTypeScale(size).rowLine)
    }

    /// At Large on the 390 the long clue opens in full without scrolling, as today.
    func test_reader_atLarge_showsTheLongClueWithoutScrolling_A1() {
        let screen = CGSize(width: 390, height: 844)
        let safeArea = SolveSafeArea(top: 101, bottom: 34)
        let l = SolveLayout.make(screen: screen, safeArea: safeArea)
        let lines = readerLines(long150, size: .large, slotWidth: l.clueSlot.width)
        XCTAssertLessThanOrEqual(lines, 4, "today's header held it in four lines")
        let h = readerHeader(long150, size: .large, screen: screen, safeArea: safeArea)
        XCTAssertFalse(h.scrolls)
        XCTAssertEqual(h.height, CGFloat(lines) * 18 + 24)
    }

    /// At AX5 the long clue is set at 49 pt and scrolls in two whole lines on the 375 and
    /// three on the 440; the short one sits on one line in the slot's own height.
    func test_reader_atAX5_onTheReferencePhones_A1() {
        let se = (CGSize(width: 375, height: 667), SolveSafeArea(top: 64, bottom: 0))
        let max = (CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34))
        let seLong = readerHeader(long150, size: .accessibility5, screen: se.0, safeArea: se.1)
        XCTAssertTrue(seLong.scrolls)
        XCTAssertEqual(seLong.visibleLines, 2)
        let maxLong = readerHeader(long150, size: .accessibility5, screen: max.0, safeArea: max.1)
        XCTAssertTrue(maxLong.scrolls)
        XCTAssertEqual(maxLong.visibleLines, 3)

        let seShort = readerHeader(short, size: .accessibility5, screen: se.0, safeArea: se.1)
        XCTAssertFalse(seShort.scrolls)
        XCTAssertEqual(seShort.visibleLines, 1)
        XCTAssertEqual(seShort.height, 94, "the AX1 slot's own height")
    }
}
