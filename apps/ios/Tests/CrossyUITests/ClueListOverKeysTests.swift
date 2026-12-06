import CoreGraphics
import XCTest

@testable import CrossyUI

// 17.4, the clue list over the keys (design/solve/UX.md, "The clue list"). The clue slot
// is the browser's pinned header and never moves; the list unrolls DOWN from it over the
// deck to the safe-area bottom, so the board stays whole and live (rule L4 holds while
// the list is open, not only at rest). These tests pin the list's frame per device, the
// downward melt's finger and flick mapping, the mirrored swipe dismissal, the row the
// list opens on, the landing cell of a row tap, and the full-clue header.

final class ClueListOverKeysTests: XCTestCase {
    private struct Device {
        let name: String
        let size: CGSize
        let safeArea: SolveSafeArea
    }

    private let devices: [Device] = [
        Device(
            name: "375x667", size: CGSize(width: 375, height: 667),
            safeArea: SolveSafeArea(top: 64, bottom: 0)),
        Device(
            name: "390x844", size: CGSize(width: 390, height: 844),
            safeArea: SolveSafeArea(top: 101, bottom: 34)),
        Device(
            name: "402x874", size: CGSize(width: 402, height: 874),
            safeArea: SolveSafeArea(top: 116, bottom: 34)),
        Device(
            name: "393x852", size: CGSize(width: 393, height: 852),
            safeArea: SolveSafeArea(top: 113, bottom: 34)),
        Device(
            name: "430x932", size: CGSize(width: 430, height: 932),
            safeArea: SolveSafeArea(top: 113, bottom: 34)),
        Device(
            name: "440x956", size: CGSize(width: 440, height: 956),
            safeArea: SolveSafeArea(top: 116, bottom: 34)),
    ]

    private func layout(_ device: Device) -> SolveLayout {
        SolveLayout.make(screen: device.size, safeArea: device.safeArea)
    }

    private func assertRect(
        _ rect: CGRect, _ x: CGFloat, _ y: CGFloat, _ width: CGFloat, _ height: CGFloat,
        _ message: String, file: StaticString = #filePath, line: UInt = #line
    ) {
        XCTAssertEqual(rect.minX, x, accuracy: 0.5, "\(message) x", file: file, line: line)
        XCTAssertEqual(rect.minY, y, accuracy: 0.5, "\(message) y", file: file, line: line)
        XCTAssertEqual(rect.width, width, accuracy: 0.5, "\(message) w", file: file, line: line)
        XCTAssertEqual(rect.height, height, accuracy: 0.5, "\(message) h", file: file, line: line)
    }

    // MARK: - The list's frame (SolveLayout)

    /// The budget table's three columns: the list starts at the slot's bottom edge and
    /// ends at the safe-area bottom (the home indicator's top, or the screen's edge on a
    /// phone with none), at the slot's width.
    func test_clueList_startsAtTheSlotAndEndsAtTheSafeAreaBottom_budgetTable() {
        let se = layout(devices[0])
        assertRect(se.clueListFrame, 12, 457, 351, 210, "375x667 list")
        assertRect(se.clueBrowserFrame, 12, 399, 351, 268, "375x667 browser")

        let standard = layout(devices[1])
        assertRect(standard.clueListFrame, 12, 563, 366, 247, "390x844 list")
        assertRect(standard.clueBrowserFrame, 12, 501, 366, 309, "390x844 browser")

        let large = layout(devices[5])
        assertRect(large.clueListFrame, 12, 648, 416, 274, "440x956 list")
        assertRect(large.clueBrowserFrame, 12, 572, 416, 350, "440x956 browser")
    }

    /// L4 with the list open: the open browser never intersects the board's frame (any
    /// grid size) or its band, and its top edge is the slot's, so nothing opens over
    /// the board.
    func test_clueList_neverIntersectsTheBoard_L4() {
        for device in devices {
            let l = layout(device)
            XCTAssertEqual(l.clueBrowserFrame.minY, l.clueSlot.minY, device.name)
            XCTAssertEqual(l.clueListFrame.minY, l.clueSlot.maxY, device.name)
            XCTAssertEqual(
                l.clueListFrame.maxY, device.size.height - device.safeArea.bottom,
                device.name)
            XCTAssertFalse(l.clueBrowserFrame.intersects(l.boardBand), device.name)
            for size in [5, 15, 21, 25] {
                let board = l.boardFrame(rows: size, cols: size)
                XCTAssertFalse(l.clueBrowserFrame.intersects(board), "\(device.name) \(size)")
            }
        }
    }

    /// The list covers the whole deck: the letter rows, the verb row and the reaction
    /// key all sit under it, so none is reachable through it.
    func test_clueList_coversTheWholeDeck() {
        for device in devices {
            let l = layout(device)
            XCTAssertTrue(l.clueListFrame.contains(l.deck), device.name)
            XCTAssertTrue(l.clueListFrame.contains(l.reactionKey), device.name)
            XCTAssertTrue(l.clueListFrame.contains(l.verbRow), device.name)
        }
    }

    // MARK: - The downward melt (GlassMorph)

    /// A slot-shaped morph that unrolls down: top edge anchored, bottom edge travels
    /// 250 points.
    private let unroll = GlassMorph(
        rest: CGRect(x: 12, y: 500, width: 366, height: 62),
        open: CGRect(x: 12, y: 500, width: 366, height: 312),
        restCornerRadius: 22,
        openCornerRadius: 24)

    /// The legacy upward melt, for the direction checks.
    private let rise = GlassMorph(
        rest: CGRect(x: 12, y: 500, width: 369, height: 52),
        open: CGRect(x: 12, y: 100, width: 369, height: 452),
        restCornerRadius: 26,
        openCornerRadius: 24)

    func test_unroll_holdsItsTopEdgeAndTravelsItsBottom() {
        XCTAssertTrue(unroll.opensDownward)
        XCTAssertFalse(rise.opensDownward)
        XCTAssertEqual(unroll.openingTravel, 250)
        XCTAssertEqual(rise.openingTravel, 400)
        let mid = unroll.frame(at: 0.5)
        XCTAssertEqual(mid.minY, 500)
        XCTAssertEqual(mid.maxY, 687)
    }

    /// SP-i1's discipline, mirrored: the finger maps 1:1 against the bottom edge's
    /// travel, and a pull DOWN opens.
    func test_unroll_fingerMapsOneToOneDownward_spI1Discipline() {
        XCTAssertEqual(unroll.progress(draggedBy: 125, from: 0), 0.5)
        XCTAssertEqual(unroll.progress(draggedBy: -62.5, from: 1), 0.75)
        XCTAssertEqual(unroll.progress(draggedBy: 900, from: 0), 1)
        XCTAssertEqual(unroll.progress(draggedBy: -900, from: 1), 0)
        // The upward melt is unchanged.
        XCTAssertEqual(rise.progress(draggedBy: -200, from: 0), 0.5)
    }

    /// The flick reads in the opening direction: down opens an unrolling list, up
    /// opens the rising one.
    func test_unroll_flickDownOpens_flickUpCloses() {
        XCTAssertEqual(unroll.openingVelocity(verticalVelocity: 600), 600)
        XCTAssertEqual(rise.openingVelocity(verticalVelocity: 600), -600)
        XCTAssertTrue(
            GlassSettle.settlesOpen(
                progress: 0.2, upwardVelocity: unroll.openingVelocity(verticalVelocity: 600)))
        XCTAssertFalse(
            GlassSettle.settlesOpen(
                progress: 0.8, upwardVelocity: unroll.openingVelocity(verticalVelocity: -600)))
    }

    // MARK: - The swipe dismissal, mirrored (PanelDismiss)

    /// The list hangs from the slot, so it rolls back UP: an upward drag on the list
    /// takes the surface only once the list rests at its end (the system-sheet
    /// arbitration, mirrored); otherwise the list scrolls.
    func test_dismiss_unrolled_takesAnUpwardDragAtTheListsEnd() {
        XCTAssertTrue(
            PanelDismiss.takes(
                progress: 1, startY: 700, headerMaxY: 562, listAtTop: false,
                listAtEnd: true, opensDownward: true,
                translation: CGSize(width: 2, height: -20)))
        // Mid-list: the list scrolls.
        XCTAssertFalse(
            PanelDismiss.takes(
                progress: 1, startY: 700, headerMaxY: 562, listAtTop: true,
                listAtEnd: false, opensDownward: true,
                translation: CGSize(width: 2, height: -20)))
        // A downward drag on an unrolled list is the list's scroll, never a dismissal.
        XCTAssertFalse(
            PanelDismiss.takes(
                progress: 1, startY: 700, headerMaxY: 562, listAtTop: true,
                listAtEnd: true, opensDownward: true,
                translation: CGSize(width: 0, height: 40)))
        // The pinned header keeps its own drag.
        XCTAssertFalse(
            PanelDismiss.takes(
                progress: 1, startY: 540, headerMaxY: 562, listAtTop: false,
                listAtEnd: true, opensDownward: true,
                translation: CGSize(width: 0, height: -40)))
        // Not before the commit distance, not sideways, not mid-settle.
        XCTAssertFalse(
            PanelDismiss.takes(
                progress: 1, startY: 700, headerMaxY: 562, listAtTop: false,
                listAtEnd: true, opensDownward: true,
                translation: CGSize(width: 0, height: -8)))
        XCTAssertFalse(
            PanelDismiss.takes(
                progress: 1, startY: 700, headerMaxY: 562, listAtTop: false,
                listAtEnd: true, opensDownward: true,
                translation: CGSize(width: 40, height: -20)))
        XCTAssertFalse(
            PanelDismiss.takes(
                progress: 0.9, startY: 700, headerMaxY: 562, listAtTop: false,
                listAtEnd: true, opensDownward: true,
                translation: CGSize(width: 0, height: -40)))
    }

    /// The rising surface (the completed sheet) keeps its old rule exactly.
    func test_dismiss_rising_keepsTheDownwardRuleAtTheListsTop() {
        XCTAssertTrue(
            PanelDismiss.takes(
                progress: 1, startY: 300, headerMaxY: 160, listAtTop: true,
                listAtEnd: false, opensDownward: false,
                translation: CGSize(width: 0, height: 20)))
        XCTAssertFalse(
            PanelDismiss.takes(
                progress: 1, startY: 300, headerMaxY: 160, listAtTop: false,
                listAtEnd: true, opensDownward: false,
                translation: CGSize(width: 0, height: 20)))
    }

    // MARK: - The row the list opens on (ClueBrowserList)

    /// A 3x3 with one block-free grid: 1A 0-2, 4A 3-5, 5A 6-8; 1D 0,3,6, 2D 1,4,7,
    /// 3D 2,5,8.
    private let book = ClueBook(
        across: [
            ClueEntry(number: 1, text: "Top", cells: [0, 1, 2], isAcross: true),
            ClueEntry(number: 4, text: "Middle", cells: [3, 4, 5], isAcross: true),
            ClueEntry(number: 5, text: "Bottom", cells: [6, 7, 8], isAcross: true),
        ],
        down: [
            ClueEntry(number: 1, text: "Left", cells: [0, 3, 6], isAcross: false),
            ClueEntry(number: 2, text: "Centre", cells: [1, 4, 7], isAcross: false),
            ClueEntry(number: 3, text: "Right", cells: [2, 5, 8], isAcross: false),
        ])

    private func anchor(_ selection: GridSelection) -> String? {
        ClueBrowserList.openingRowId(
            across: ClueBrowserList.rows(book.across, selection: selection, filled: []),
            down: ClueBrowserList.rows(book.down, selection: selection, filled: []))
    }

    /// A late Down clue opens in the Down section on its own row, not at 1-Across.
    func test_openingRow_isTheCurrentClueInTheCurrentDirection() {
        XCTAssertEqual(anchor(GridSelection(cell: 8, isAcross: false)), "3D")
        XCTAssertEqual(anchor(GridSelection(cell: 8, isAcross: true)), "5A")
        XCTAssertEqual(anchor(GridSelection(cell: 0, isAcross: true)), "1A")
    }

    /// No word on the solving axis (a cell whose run is one letter): the crossing word
    /// is the next best anchor; nothing at all leaves the list at its top.
    func test_openingRow_fallsBackToTheCrossingWordThenTheTop() {
        let across = [
            ClueBrowserList.Row(
                clue: book.across[0], isCurrent: false, isCrossing: false, isDimmed: false)
        ]
        let down = [
            ClueBrowserList.Row(
                clue: book.down[2], isCurrent: false, isCrossing: true, isDimmed: false)
        ]
        XCTAssertEqual(ClueBrowserList.openingRowId(across: across, down: down), "3D")
        let none = [
            ClueBrowserList.Row(
                clue: book.down[2], isCurrent: false, isCrossing: false, isDimmed: false)
        ]
        XCTAssertNil(ClueBrowserList.openingRowId(across: across, down: none))
    }

    // MARK: - Where a row tap lands (ClueBrowserList)

    /// A row tap lands where the next and previous keys would: the word's first empty
    /// cell scanned from its start, with its axis set.
    func test_rowTap_landsOnTheFirstEmptyCell_tabParity() {
        let down = book.down[1]  // 2D: 1, 4, 7
        let empty = ClueBrowserList.rowTapTarget(down, filled: [])
        XCTAssertEqual(empty, GridSelection(cell: 1, isAcross: false))
        let partly = ClueBrowserList.rowTapTarget(down, filled: [1])
        XCTAssertEqual(partly, GridSelection(cell: 4, isAcross: false))
        let gap = ClueBrowserList.rowTapTarget(down, filled: [1, 7])
        XCTAssertEqual(gap, GridSelection(cell: 4, isAcross: false))
    }

    /// A full word falls back to its first cell.
    func test_rowTap_fullWordFallsBackToTheFirstCell() {
        let across = book.across[2]  // 5A: 6, 7, 8
        XCTAssertEqual(
            ClueBrowserList.rowTapTarget(across, filled: [6, 7, 8]),
            GridSelection(cell: 6, isAcross: true))
    }

    // MARK: - The full-clue header (ClueSlotType)

    /// Open, the header shows the clue in full (a7 made it the reader, superseding the
    /// four-line cap and its step to 13 pt): every line at the clue size, no tail fade.
    /// Four lines at Large are today's header exactly; a longer clue grows the header
    /// to its share of the panel and scrolls (`ClueListTextSizeTests`).
    func test_openHeader_showsTheFullClue() {
        XCTAssertEqual(
            ClueReader.header(restHeight: 62, panelHeight: 309, lineHeight: 18, lines: 4),
            ClueReader.Header(height: 18 * 4 + ClueSlotType.openHeaderPadding * 2, scrolls: false))
        XCTAssertEqual(
            ClueReader.header(restHeight: 62, panelHeight: 309, lineHeight: 18, lines: 6),
            ClueReader.Header(height: 18 * 6 + ClueSlotType.openHeaderPadding * 2, scrolls: false))
        XCTAssertTrue(
            ClueReader.header(restHeight: 62, panelHeight: 309, lineHeight: 18, lines: 12).scrolls)
    }

    /// The header grows downward only when the clue needs more than the slot: never
    /// shorter than the slot, and its lines plus the header's air otherwise.
    func test_openHeader_growsOnlyWhenTheClueNeedsIt() {
        XCTAssertEqual(
            ClueSlotType.openHeaderHeight(restHeight: 62, lineHeight: 18, lines: 2), 62)
        XCTAssertEqual(
            ClueSlotType.openHeaderHeight(restHeight: 62, lineHeight: 18, lines: 4),
            18 * 4 + ClueSlotType.openHeaderPadding * 2)
    }
}
