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

    /// SF Pro's published text tracking, applied by hand to the measure and the draw
    /// alike. Today's two sizes keep their values; the larger sizes the slot now shows
    /// follow the same published table instead of a flat -0.31.
    func test_tracking_followsThePublishedTable_A1() {
        XCTAssertEqual(ClueSlotMeasure.tracking(fontSize: 12), 0)
        XCTAssertEqual(ClueSlotMeasure.tracking(fontSize: 13), -0.08)
        XCTAssertEqual(ClueSlotMeasure.tracking(fontSize: 15), -0.23)
        XCTAssertEqual(ClueSlotMeasure.tracking(fontSize: 14), -0.15)
        XCTAssertEqual(ClueSlotMeasure.tracking(fontSize: 17), -0.43)
        XCTAssertEqual(ClueSlotMeasure.tracking(fontSize: 19), -0.45)
        XCTAssertEqual(ClueSlotMeasure.tracking(fontSize: 21), -0.36)
        XCTAssertEqual(ClueSlotMeasure.tracking(fontSize: 23), -0.17)
        XCTAssertEqual(ClueSlotMeasure.tracking(fontSize: 25), 0.07)
    }
}
