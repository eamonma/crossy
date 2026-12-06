import CoreText
import SwiftUI
import XCTest

@testable import CrossyUI

// The clue slot's type follows the system text size (design/solve/ACCESSIBILITY.md,
// "The sizes"; rule A1). The table is Apple's published scale for the slot's three text
// styles (Subheadline for the clue, Footnote for its step, Caption 1 for the tag, Body
// for the rebus entry), pinned so the macOS host computes what a phone does. In the slot,
// sizes past AX1 render at AX1 (the clamp). At Large every value is today's.

final class SlotTypeScaleTests: XCTestCase {
    private let sizes = SlotTextSize.allCases

    func test_twelveSizes_inTheSystemsOrder_A1() {
        XCTAssertEqual(
            sizes,
            [
                .xSmall, .small, .medium, .large, .xLarge, .xxLarge, .xxxLarge,
                .accessibility1, .accessibility2, .accessibility3, .accessibility4,
                .accessibility5,
            ])
    }

    /// Apple's published sizes, unclamped: the reader (a7) and the list use these.
    func test_publishedTable_unclamped_A1() {
        let clue: [CGFloat] = [12, 13, 14, 15, 17, 19, 21, 25, 30, 36, 42, 49]
        let step: [CGFloat] = [12, 12, 12, 13, 15, 17, 19, 23, 27, 33, 38, 44]
        let tag: [CGFloat] = [11, 11, 11, 12, 14, 16, 18, 22, 26, 32, 37, 43]
        let rebus: [CGFloat] = [14, 15, 16, 17, 19, 21, 23, 28, 33, 40, 47, 53]
        for (index, size) in sizes.enumerated() {
            let scale = SlotTypeScale.published(size)
            XCTAssertEqual(scale.clue, clue[index], "\(size) clue")
            XCTAssertEqual(scale.step, step[index], "\(size) step")
            XCTAssertEqual(scale.tag, tag[index], "\(size) tag")
            XCTAssertEqual(scale.rebus, rebus[index], "\(size) rebus")
        }
    }

    /// The slot clamps at AX1 in place: AX2 to AX5 render exactly as AX1.
    func test_slot_clampsAtAX1_A1() {
        XCTAssertEqual(SlotTypeScale.clamp, .accessibility1)
        let ax1 = SlotTypeScale(.accessibility1)
        for size in sizes where size > .accessibility1 {
            XCTAssertEqual(SlotTypeScale(size), ax1, "\(size)")
        }
        for size in sizes where size <= .accessibility1 {
            XCTAssertEqual(SlotTypeScale(size), SlotTypeScale.published(size), "\(size)")
        }
    }

    /// At Large every value equals today's: 15 pt clue, 13 pt step, 12 pt tag, 17 pt
    /// rebus entry, 18 and 16 pt lines.
    func test_large_isTodaysType_A1() {
        let large = SlotTypeScale(.large)
        XCTAssertEqual(large, SlotTypeScale.large)
        XCTAssertEqual(large.clue, ClueSlotType.regularSize)
        XCTAssertEqual(large.step, ClueSlotType.smallSize)
        XCTAssertEqual(large.tag, ClueSlotMeasure.labelSize)
        XCTAssertEqual(large.rebus, 17)
        XCTAssertEqual(large.clueLine, 18)
        XCTAssertEqual(large.stepLine, 16)
        XCTAssertEqual(large.labelGap, ClueSlotMeasure.labelGap)
    }

    /// The pinned line heights (the contract's table), xS through AX1.
    func test_lineHeights_pinned_A1() {
        let clueLine: [CGFloat] = [15, 16, 17, 18, 21, 23, 25, 30]
        let stepLine: [CGFloat] = [15, 15, 15, 16, 18, 21, 23, 28]
        for (index, size) in sizes.prefix(8).enumerated() {
            XCTAssertEqual(SlotTypeScale(size).clueLine, clueLine[index], "\(size)")
            XCTAssertEqual(SlotTypeScale(size).stepLine, stepLine[index], "\(size)")
        }
    }

    /// Measure and layout agree: the layout's pinned line heights are the very heights
    /// the slot's drawing face measures (ascent plus descent plus leading, ceiled), at
    /// every size the slot can show.
    func test_pinnedLineHeights_matchTheSlotsMeasuredFace_A1() {
        for size in sizes {
            let scale = SlotTypeScale(size)
            XCTAssertEqual(
                scale.clueLine, ClueSlotMeasure.lineHeight(fontSize: scale.clue), "\(size) clue")
            XCTAssertEqual(
                scale.stepLine, ClueSlotMeasure.lineHeight(fontSize: scale.step), "\(size) step")
        }
    }

    /// The system's setting maps one to one onto the twelve sizes.
    func test_dynamicTypeSize_mapsOneToOne_A1() {
        let system: [DynamicTypeSize] = [
            .xSmall, .small, .medium, .large, .xLarge, .xxLarge, .xxxLarge,
            .accessibility1, .accessibility2, .accessibility3, .accessibility4,
            .accessibility5,
        ]
        XCTAssertEqual(system.map(SlotTextSize.init), sizes)
    }

    // MARK: - The tag column

    /// The run-in label column follows the tag's size, and at Large is today's.
    func test_labelColumn_followsTheTagSize_A1() {
        XCTAssertEqual(
            ClueSlotMeasure.labelColumn(maxClueNumber: 72, scale: .large),
            ClueSlotMeasure.labelColumn(maxClueNumber: 72))
        var previous: CGFloat = 0
        for size in sizes.prefix(8) {
            let column = ClueSlotMeasure.labelColumn(maxClueNumber: 72, scale: SlotTypeScale(size))
            XCTAssertGreaterThanOrEqual(column, previous, "\(size)")
            previous = column
        }
        XCTAssertGreaterThan(
            ClueSlotMeasure.labelColumn(maxClueNumber: 72, scale: SlotTypeScale(.accessibility1)),
            ClueSlotMeasure.labelColumn(maxClueNumber: 72) * 1.5)
    }

    // MARK: - Tracking

    /// The slot's tracking is the system face's own size-specific tracking: the normal
    /// track of SF's `trak` table, interpolated between its sizes and rounded to a
    /// hundredth of a point (how Apple publishes it). Today's 13 and 15 pt values stand;
    /// 23 to 25 pt correct a2's hand-filled values (-0.17, -0.07, +0.07), which came
    /// from an older published table, not the font.
    func test_tracking_isTheFacesOwnTrackTable_A1() {
        let expected: [(CGFloat, CGFloat)] = [
            (12, 0), (13, -0.08), (14, -0.15), (15, -0.23), (16, -0.31), (17, -0.43),
            (19, -0.45), (21, -0.36), (23, -0.10), (25, 0.14), (30, 0.40), (49, 0.35),
        ]
        for (size, tracking) in expected {
            XCTAssertEqual(
                ClueSlotMeasure.tracking(fontSize: size), tracking, accuracy: 1e-9, "\(size) pt")
        }
    }

    /// The pinned track table is the one in the font this machine draws with, so a face
    /// that changes its tracking fails here instead of drifting silently.
    func test_pinnedTrackTable_matchesTheSystemFont_A1() throws {
        let font = ClueSlotMeasure.font(size: 15)
        let table = try XCTUnwrap(
            CTFontCopyTable(font, CTFontTableTag(kCTFontTableTrak), []) as Data?)
        func u16(_ o: Int) -> Int { Int(table[o]) << 8 | Int(table[o + 1]) }
        func fixed(_ o: Int) -> CGFloat {
            CGFloat(Int32(bitPattern: UInt32(u16(o) << 16 | u16(o + 2)))) / 65536
        }
        let horizontal = u16(6)
        let tracks = u16(horizontal)
        let count = u16(horizontal + 2)
        let sizeTable = u16(horizontal + 4) << 16 | u16(horizontal + 6)
        let sizes = (0..<count).map { fixed(sizeTable + $0 * 4) }
        let normal = try XCTUnwrap(
            (0..<tracks).map { horizontal + 8 + $0 * 8 }.first { fixed($0) == 0 })
        let units = (0..<count).map {
            CGFloat(Int16(bitPattern: UInt16(u16(u16(normal + 6) + $0 * 2))))
        }
        XCTAssertEqual(CTFontGetUnitsPerEm(font), 2048)
        XCTAssertEqual(sizes, ClueSlotMeasure.trackSizes)
        XCTAssertEqual(units, ClueSlotMeasure.trackUnits)
    }
}
