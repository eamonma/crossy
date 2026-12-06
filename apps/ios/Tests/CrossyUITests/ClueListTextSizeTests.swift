import CoreText
import XCTest

@testable import CrossyUI

// a7, the reader and the clue list at text size (design/solve/ACCESSIBILITY.md, A1; "full
// size on demand"). The list's rows, numbers and section headers follow the system text
// size through one pinned table, unclamped (the list scrolls; nothing is budgeted). The
// open list's pinned header IS the reader: the current clue at the full requested size,
// uncapped by the slot's AX1 clamp, every line shown, no fade. It grows downward from the
// slot to at most `ClueReader.share` of the open panel and scrolls past that, so the list
// below always keeps a window. At Large every value is today's.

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

    // MARK: - The reader's frame (pure)

    /// Never shorter than the slot; the clue's lines plus the header's air when they
    /// fit, exactly today's open header for a clue of four lines or fewer at Large.
    func test_reader_growsOnlyWhenTheClueNeedsIt_A1() {
        XCTAssertEqual(
            ClueReader.header(restHeight: 62, panelHeight: 309, lineHeight: 18, lines: 2),
            ClueReader.Header(height: 62, scrolls: false))
        for lines in 1...4 {
            XCTAssertEqual(
                ClueReader.header(restHeight: 62, panelHeight: 309, lineHeight: 18, lines: lines)
                    .height,
                ClueSlotType.openHeaderHeight(restHeight: 62, lineHeight: 18, lines: lines))
        }
    }

    /// Past its share of the panel the reader stops growing and scrolls: every line is
    /// still there, none fades, and the list keeps the rest of the panel.
    func test_reader_capsAtItsShareOfThePanel_andScrolls_A1() {
        let header = ClueReader.header(restHeight: 94, panelHeight: 304, lineHeight: 58, lines: 13)
        XCTAssertEqual(header.height, 304 * ClueReader.share, accuracy: 0.001)
        XCTAssertTrue(header.scrolls)
        XCTAssertEqual(ClueReader.contentHeight(lineHeight: 58, lines: 13), 58 * 13 + 24)
    }

    /// L4 and the list's window at every size on every reference device: the reader
    /// never leaves the open browser's frame, never starts above the slot, and leaves
    /// the list at least the rest of its share.
    func test_reader_staysInsideTheBrowser_andLeavesTheListAWindow_A1_L4() {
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
                for lines in [1, 4, 40] {
                    let header = ClueReader.header(
                        restHeight: l.clueSlot.height, panelHeight: panel,
                        lineHeight: SlotTypeScale.reader(size).clueLine, lines: lines)
                    let tag = "\(screen) \(size) \(lines)"
                    XCTAssertGreaterThanOrEqual(header.height, l.clueSlot.height, tag)
                    XCTAssertLessThanOrEqual(
                        header.height, max(l.clueSlot.height, panel * ClueReader.share), tag)
                    XCTAssertGreaterThan(panel - header.height, 0, tag)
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

    /// At Large on the 390 the long clue opens in full without scrolling, as today.
    func test_reader_atLarge_showsTheLongClueWithoutScrolling_A1() {
        let l = SolveLayout.make(
            screen: CGSize(width: 390, height: 844), safeArea: SolveSafeArea(top: 101, bottom: 34))
        let lines = readerLines(long150, size: .large, slotWidth: l.clueSlot.width)
        XCTAssertLessThanOrEqual(lines, 4, "today's header held it in four lines")
        let header = ClueReader.header(
            restHeight: l.clueSlot.height, panelHeight: l.clueBrowserFrame.height,
            lineHeight: 18, lines: lines)
        XCTAssertFalse(header.scrolls)
        XCTAssertEqual(header.height, CGFloat(lines) * 18 + 24)
    }

    /// At AX5 on the 375 the long clue is set at 49 pt, every line, and scrolls; the
    /// short one sits on one line in the slot's own height.
    func test_reader_atAX5_onTheCompactPhone_A1() {
        let l = SolveLayout.make(
            screen: CGSize(width: 375, height: 667), safeArea: SolveSafeArea(top: 64, bottom: 0),
            textSize: .accessibility5)
        let longLines = readerLines(long150, size: .accessibility5, slotWidth: l.clueSlot.width)
        XCTAssertGreaterThan(longLines, 6)
        let long = ClueReader.header(
            restHeight: l.clueSlot.height, panelHeight: l.clueBrowserFrame.height,
            lineHeight: 58, lines: longLines)
        XCTAssertTrue(long.scrolls)

        let shortLines = readerLines(short, size: .accessibility5, slotWidth: l.clueSlot.width)
        XCTAssertEqual(shortLines, 1)
        let header = ClueReader.header(
            restHeight: l.clueSlot.height, panelHeight: l.clueBrowserFrame.height,
            lineHeight: 58, lines: shortLines)
        XCTAssertEqual(header, ClueReader.Header(height: l.clueSlot.height, scrolls: false))
    }
}
