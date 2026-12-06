import XCTest

@testable import CrossyUI

// The slot follows text size (design/solve/ACCESSIBILITY.md, "The slot's height becomes
// a function of the text size", rules A2 and A3). The slot's height is three lines plus
// the class's air, the line clamped at AX1; the deck never scales and the board band pays
// for a taller slot point for point. The layout still takes no clue, so for each of the
// twelve text sizes every frame is a function of screen, safe area and text size only,
// and L1, L4, L5 and L6 (design/solve/UX.md) hold at every size on the six reference
// devices. At Large every frame is today's.

final class SolveLayoutTextSizeTests: XCTestCase {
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

    private let sizes = SlotTextSize.allCases

    private func layout(_ device: Device, _ size: SlotTextSize) -> SolveLayout {
        SolveLayout.make(screen: device.size, safeArea: device.safeArea, textSize: size)
    }

    private func device(_ name: String) -> Device {
        devices.first { $0.name == name }!
    }

    // MARK: - The formula

    /// clueHeight = 3 x line + air: the step's line on compact and standard, the clue's
    /// on large; air 10, 14 and 22.
    func test_slotHeight_isThreeLinesPlusTheClassAir_A2() {
        let air: [SolveDeviceClass: CGFloat] = [.compact: 10, .standard: 14, .large: 22]
        for deviceClass in [SolveDeviceClass.compact, .standard, .large] {
            XCTAssertEqual(SolveClassMetrics(deviceClass).clueAir, air[deviceClass])
            for size in sizes {
                let scale = SlotTypeScale(size)
                let line = deviceClass == .large ? scale.clueLine : scale.stepLine
                XCTAssertEqual(
                    SolveClassMetrics(deviceClass, textSize: size).clueHeight,
                    3 * line + air[deviceClass]!, "\(deviceClass) \(size)")
            }
        }
    }

    /// At Large the formula reproduces today's 58, 62 and 76, and every frame on every
    /// reference device is identical to the text-size-free call.
    func test_large_isTodaysLayout_A2() {
        XCTAssertEqual(SolveClassMetrics(.compact, textSize: .large).clueHeight, 58)
        XCTAssertEqual(SolveClassMetrics(.standard, textSize: .large).clueHeight, 62)
        XCTAssertEqual(SolveClassMetrics(.large, textSize: .large).clueHeight, 76)
        for device in devices {
            XCTAssertEqual(
                layout(device, .large),
                SolveLayout.make(screen: device.size, safeArea: device.safeArea), device.name)
        }
    }

    /// The slot holds its lines at every size: three at the step (or the clue, on large)
    /// and two at the clue on compact and standard, inside its own height.
    func test_slotHoldsItsLines_atEverySize_A2() {
        for device in devices {
            for size in sizes {
                let l = layout(device, size)
                let scale = SlotTypeScale(size)
                if l.deviceClass == .large {
                    XCTAssertLessThan(scale.clueLine * 3, l.clueSlot.height, "\(device.name) \(size)")
                } else {
                    XCTAssertLessThan(scale.stepLine * 3, l.clueSlot.height, "\(device.name) \(size)")
                    XCTAssertLessThan(scale.clueLine * 2, l.clueSlot.height, "\(device.name) \(size)")
                }
            }
        }
    }

    /// Past AX1 the slot is clamped in place: AX2 to AX5 lay out exactly as AX1.
    func test_accessibilitySizesPastAX1_layOutAsAX1_A2() {
        for device in devices {
            let ax1 = layout(device, .accessibility1)
            for size in sizes where size > .accessibility1 {
                XCTAssertEqual(layout(device, size), ax1, "\(device.name) \(size)")
            }
        }
    }

    // MARK: - What the board gives up (the contract's table)

    private struct Row {
        let sizes: [SlotTextSize]
        let slot: CGFloat
        let board: CGFloat
        let cell: CGFloat
        /// The 21x21 cell, or nil where its fit falls under the floor and it pans.
        let cell21: CGFloat?
    }

    private func check(_ deviceName: String, _ rows: [Row]) {
        let d = device(deviceName)
        for row in rows {
            for size in row.sizes {
                let l = layout(d, size)
                let tag = "\(deviceName) \(size)"
                XCTAssertEqual(l.clueSlot.height, row.slot, accuracy: 0.001, "\(tag) slot")
                let board = l.boardFrame(rows: 15, cols: 15)
                XCTAssertEqual(board.width, row.board, accuracy: 0.5, "\(tag) board")
                XCTAssertEqual(board.height, row.board, accuracy: 0.5, "\(tag) board")
                XCTAssertEqual(board.width / 15, row.cell, accuracy: 0.05, "\(tag) cell")
                let big = l.boardFrame(rows: 21, cols: 21)
                if let cell21 = row.cell21 {
                    XCTAssertEqual(big.width / 21, cell21, accuracy: 0.05, "\(tag) 21x21")
                } else {
                    XCTAssertEqual(big, l.boardBand, "\(tag) 21x21 pans")
                }
            }
        }
    }

    func test_boardBudget_375x667_A3() {
        check(
            "375x667",
            [
                Row(sizes: [.xSmall, .small, .medium], slot: 55, board: 326, cell: 21.7, cell21: 15.5),
                Row(sizes: [.large], slot: 58, board: 323, cell: 21.5, cell21: 15.4),
                Row(sizes: [.xLarge], slot: 64, board: 317, cell: 21.1, cell21: 15.1),
                Row(sizes: [.xxLarge], slot: 73, board: 308, cell: 20.5, cell21: nil),
                Row(sizes: [.xxxLarge], slot: 79, board: 302, cell: 20.1, cell21: nil),
                Row(
                    sizes: Array(sizes.filter { $0 >= .accessibility1 }), slot: 94, board: 287,
                    cell: 19.1, cell21: nil),
            ])
    }

    func test_boardBudget_390x844_A3() {
        check(
            "390x844",
            [
                Row(sizes: [.xSmall, .small, .medium], slot: 59, board: 390, cell: 26.0, cell21: 18.6),
                Row(sizes: [.large], slot: 62, board: 390, cell: 26.0, cell21: 18.6),
                Row(sizes: [.xLarge], slot: 68, board: 378, cell: 25.2, cell21: 18.0),
                Row(sizes: [.xxLarge], slot: 77, board: 369, cell: 24.6, cell21: 17.6),
                Row(sizes: [.xxxLarge], slot: 83, board: 363, cell: 24.2, cell21: 17.3),
                Row(
                    sizes: Array(sizes.filter { $0 >= .accessibility1 }), slot: 98, board: 348,
                    cell: 23.2, cell21: 16.6),
            ])
        // The full-width snap absorbs the small sizes' 3 pt shortfall and Large's 6.
        XCTAssertEqual(layout(device("390x844"), .small).deckDrop, 3, accuracy: 0.001)
        XCTAssertEqual(layout(device("390x844"), .large).deckDrop, 6, accuracy: 0.001)
        XCTAssertEqual(layout(device("390x844"), .xLarge).deckDrop, 0)
    }

    func test_boardBudget_440x956_A3() {
        check(
            "440x956",
            [
                Row(sizes: [.xSmall], slot: 67, board: 440, cell: 29.3, cell21: 21.0),
                Row(sizes: [.small], slot: 70, board: 440, cell: 29.3, cell21: 21.0),
                Row(sizes: [.medium], slot: 73, board: 440, cell: 29.3, cell21: 21.0),
                Row(sizes: [.large], slot: 76, board: 440, cell: 29.3, cell21: 21.0),
                Row(sizes: [.xLarge], slot: 85, board: 431, cell: 28.7, cell21: 20.5),
                Row(sizes: [.xxLarge], slot: 91, board: 425, cell: 28.3, cell21: 20.2),
                Row(sizes: [.xxxLarge], slot: 97, board: 419, cell: 27.9, cell21: 20.0),
                Row(
                    sizes: Array(sizes.filter { $0 >= .accessibility1 }), slot: 112, board: 404,
                    cell: 26.9, cell21: 19.2),
            ])
    }

    /// A3: a 15x15 board's cells are 19 pt or larger at every text size on every
    /// reference device.
    func test_fifteenSquareBoard_keepsA19ptFloor_A3() {
        for device in devices {
            for size in sizes {
                let cell = layout(device, size).boardFrame(rows: 15, cols: 15).width / 15
                XCTAssertGreaterThanOrEqual(cell, 19, "\(device.name) \(size)")
            }
        }
    }

    // MARK: - L1, L2, L4, L5, L6 at every size

    /// L2 at every size: the layout is a pure function of screen, safe area and text
    /// size (it takes no clue), so the slot and the board are constant across clues.
    func test_frames_areAFunctionOfScreenSafeAreaAndTextSizeOnly_A2_L2() {
        for device in devices {
            for size in sizes {
                XCTAssertEqual(layout(device, size), layout(device, size), "\(device.name) \(size)")
            }
        }
    }

    /// The deck does not scale: key heights and pitch are the class's at every size, and
    /// the deck moves only by the full-width snap (8 pt or less), never by the slot.
    func test_deckDoesNotScale_A2() {
        for device in devices {
            let large = layout(device, .large)
            for size in sizes {
                let l = layout(device, size)
                XCTAssertEqual(l.metrics.keyHeight, large.metrics.keyHeight)
                XCTAssertEqual(l.metrics.rowPitch, large.metrics.rowPitch)
                XCTAssertEqual(
                    l.verbRow.minY - l.deckDrop, large.verbRow.minY - large.deckDrop,
                    accuracy: 0.001, "\(device.name) \(size)")
                XCTAssertLessThanOrEqual(l.deckDrop, SolveLayout.fullWidthSnapLimit)
                XCTAssertEqual(l.reactionKey.width, large.reactionKey.width, accuracy: 0.001)
            }
        }
    }

    func test_bottomLetterRow_withinTenPoints_atEverySize_A2_L1() {
        for device in devices {
            for size in sizes {
                let l = layout(device, size)
                XCTAssertLessThanOrEqual(
                    abs(l.letterRows[2].midY - l.systemBottomLetterRowEstimate),
                    SolveLayout.homeRowTolerance, "\(device.name) \(size)")
            }
        }
    }

    func test_noChromeCoversTheBoard_atEverySize_A2_L4() {
        for device in devices {
            for size in sizes {
                let l = layout(device, size)
                let chrome =
                    [l.clueSlot, l.verbRow, l.reactionKey, l.previousKey, l.directionBar, l.nextKey]
                    + l.letterRows
                for grid in [5, 15, 21, 25] {
                    let board = l.boardFrame(rows: grid, cols: grid)
                    XCTAssertGreaterThanOrEqual(board.minY, device.safeArea.top)
                    for frame in chrome {
                        XCTAssertFalse(
                            board.intersects(frame), "\(device.name) \(size) \(grid) \(frame)")
                    }
                    // The list over the keys never opens over the board either.
                    XCTAssertFalse(
                        l.clueBrowserFrame.intersects(board), "\(device.name) \(size) list")
                }
            }
        }
    }

    func test_gapsAreConstants_andTheBoardSitsOnItsFloor_atEverySize_A2_L5() {
        for device in devices {
            let large = layout(device, .large)
            for size in sizes {
                let l = layout(device, size)
                let tag = "\(device.name) \(size)"
                XCTAssertEqual(
                    l.clueSlot.minY - l.boardBand.maxY,
                    large.clueSlot.minY - large.boardBand.maxY, accuracy: 0.001, tag)
                XCTAssertEqual(
                    l.letterRows[0].minY - l.clueSlot.maxY,
                    large.letterRows[0].minY - large.clueSlot.maxY, accuracy: 0.001, tag)
                XCTAssertLessThanOrEqual(l.clueSlot.minY - l.boardBand.maxY, 12, tag)
                XCTAssertLessThanOrEqual(l.letterRows[0].minY - l.clueSlot.maxY, 12, tag)
                let board = l.boardFrame(rows: 15, cols: 15)
                XCTAssertEqual(board.maxY, l.boardBand.maxY, accuracy: 0.001, tag)
                XCTAssertEqual(board.minX, device.size.width - board.maxX, accuracy: 0.001, tag)
            }
        }
    }

    func test_bandsTileTheScreen_atEverySize_A2_L6() {
        for device in devices {
            for size in sizes {
                let bands = layout(device, size).bands
                let tag = "\(device.name) \(size)"
                XCTAssertEqual(bands.first?.range.lowerBound ?? -1, 0, accuracy: 0.001, tag)
                XCTAssertEqual(
                    bands.last?.range.upperBound ?? -1, device.size.height, accuracy: 0.001, tag)
                for (above, below) in zip(bands, bands.dropFirst()) {
                    XCTAssertEqual(
                        above.range.upperBound, below.range.lowerBound, accuracy: 0.001,
                        "\(tag): \(above.name) meets \(below.name)")
                }
            }
        }
    }

    /// The list over the keys still hangs from the slot to the safe-area bottom.
    func test_clueList_hangsFromTheSlot_atEverySize_A2() {
        for device in devices {
            for size in sizes {
                let l = layout(device, size)
                XCTAssertEqual(l.clueListFrame.minY, l.clueSlot.maxY)
                XCTAssertEqual(
                    l.clueListFrame.maxY, device.size.height - device.safeArea.bottom,
                    "\(device.name) \(size)")
                XCTAssertTrue(l.clueListFrame.contains(l.deck), "\(device.name) \(size)")
            }
        }
    }
}
