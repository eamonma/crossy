import XCTest

@testable import CrossyUI

// The Home Row layout contract (design/solve/UX.md, owner ruling 2026-12-05). One pure
// function of (screen size, safe area) produces every band of the solve screen; these
// tests pin the budget table's three columns exactly, the class rule for devices off
// the table, and rules L1 (hands know the keys), L2 (clue length moves nothing), L4
// (chrome never covers its subject), L5 (slack rises) and L6 (truth by construction).

final class SolveLayoutTests: XCTestCase {
    /// One device the rules are checked on. `systemBottomLetterRow` is the system
    /// keyboard's bottom letter-row centre; `measured` says whether it was read off an
    /// iOS 27 simulator screenshot or derived (see each case).
    private struct Device {
        let name: String
        let size: CGSize
        let safeArea: SolveSafeArea
        let systemBottomLetterRow: CGFloat
        let measured: Bool
    }

    /// Safe-area tops are the status bar plus the 54 pt system toolbar (44 on the
    /// Touch ID SE), the room container's real top inset.
    private let devices: [Device] = [
        // Derived, not measured: a 216 pt keyboard of four 54 pt rows on a screen with
        // no home indicator puts the bottom letter row's centre at 586.
        Device(
            name: "375x667", size: CGSize(width: 375, height: 667),
            safeArea: SolveSafeArea(top: 64, bottom: 0),
            systemBottomLetterRow: 586, measured: false),
        // Measured (iOS 27, iPhone 17e): rows at 594, 648, 702; space row 756.
        Device(
            name: "390x844", size: CGSize(width: 390, height: 844),
            safeArea: SolveSafeArea(top: 101, bottom: 34),
            systemBottomLetterRow: 702, measured: true),
        // Derived: the 390x844 keyboard's offset from the bottom edge (142 pt).
        Device(
            name: "402x874", size: CGSize(width: 402, height: 874),
            safeArea: SolveSafeArea(top: 116, bottom: 34),
            systemBottomLetterRow: 874 - 142, measured: false),
        // Derived: the 390x844 keyboard's offset from the bottom edge (142 pt).
        Device(
            name: "393x852", size: CGSize(width: 393, height: 852),
            safeArea: SolveSafeArea(top: 113, bottom: 34),
            systemBottomLetterRow: 852 - 142, measured: false),
        // Derived: the 440x956 keyboard's offset from the bottom edge (156 pt).
        Device(
            name: "430x932", size: CGSize(width: 430, height: 932),
            safeArea: SolveSafeArea(top: 113, bottom: 34),
            systemBottomLetterRow: 932 - 156, measured: false),
        // Measured (iOS 27, iPhone 18 Pro Max): rows at 688, 744, 800; space row 856.
        Device(
            name: "440x956", size: CGSize(width: 440, height: 956),
            safeArea: SolveSafeArea(top: 116, bottom: 34),
            systemBottomLetterRow: 800, measured: true),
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

    // MARK: - The device class

    func test_deviceClass_isPickedByWidthAlone() {
        XCTAssertEqual(SolveDeviceClass(width: 320), .compact)
        XCTAssertEqual(SolveDeviceClass(width: 379.9), .compact)
        XCTAssertEqual(SolveDeviceClass(width: 380), .standard)
        XCTAssertEqual(SolveDeviceClass(width: 419.9), .standard)
        XCTAssertEqual(SolveDeviceClass(width: 420), .large)
        XCTAssertEqual(SolveDeviceClass(width: 440), .large)
    }

    // MARK: - The budget table (design/solve/UX.md), exact within 0.5 pt

    func test_budget_375x667_compact_L6() {
        let l = layout(devices[0])
        XCTAssertEqual(l.deviceClass, .compact)
        assertRect(l.boardFrame(rows: 15, cols: 15), 26, 68, 323, 323, "board")
        XCTAssertEqual(l.boardFrame(rows: 15, cols: 15).width / 15, 21.5, accuracy: 0.05)
        assertRect(l.clueSlot, 12, 399, 351, 58, "clue slot")
        assertRect(l.letterRows[0], 12, 465, 351, 44, "letter row 1")
        assertRect(l.letterRows[1], 12, 515, 351, 44, "letter row 2")
        assertRect(l.letterRows[2], 12, 565, 351, 44, "letter row 3")
        assertRect(l.verbRow, 12, 615, 351, 44, "verb row")
        XCTAssertEqual(667 - l.verbRow.maxY, 8, accuracy: 0.5, "below")
    }

    /// The full-width snap: the height-bound board would fall 6 pt short of the
    /// screen's width, so the deck drops 6 pt (out of the pad under the verb row) and
    /// the board runs the full width; no sliver of canvas beside it.
    func test_budget_390x844_standard_snapsToFullWidth_L6() {
        let l = layout(devices[1])
        XCTAssertEqual(l.deviceClass, .standard)
        XCTAssertEqual(l.deckDrop, 6, accuracy: 0.001)
        assertRect(l.boardFrame(rows: 15, cols: 15), 0, 105, 390, 390, "board")
        XCTAssertEqual(l.boardFrame(rows: 15, cols: 15).width / 15, 26, accuracy: 0.05)
        assertRect(l.clueSlot, 12, 501, 366, 62, "clue slot")
        assertRect(l.letterRows[0], 12, 571, 366, 50, "letter row 1")
        assertRect(l.letterRows[1], 12, 628, 366, 50, "letter row 2")
        assertRect(l.letterRows[2], 12, 685, 366, 50, "letter row 3")
        assertRect(l.verbRow, 12, 742, 366, 50, "verb row")
        XCTAssertEqual(844 - 34 - l.verbRow.maxY, 18, accuracy: 0.5, "below")
    }

    /// 402x874 falls 3 pt short: it snaps too.
    func test_402x874_snapsToFullWidth_L5() {
        let l = layout(devices[2])
        XCTAssertEqual(l.deckDrop, 3, accuracy: 0.001)
        assertRect(l.boardFrame(rows: 15, cols: 15), 0, 120, 402, 402, "board")
        XCTAssertEqual(874 - 34 - l.verbRow.maxY, 21, accuracy: 0.5, "below")
    }

    /// Shortfalls past 8 pt (the compact class, and the 393 and 430 phones) keep the
    /// inset, centred board; a board already full width needs no drop.
    func test_noSnap_pastEightPointsOrWithNoShortfall_L5() {
        for index in [0, 3, 4, 5] {
            XCTAssertEqual(layout(devices[index]).deckDrop, 0, devices[index].name)
        }
        XCTAssertEqual(layout(devices[0]).boardFrame(rows: 15, cols: 15).minX, 26)
    }

    /// Rule 1 outranks the snap. A large-class phone's bottom letter row already sits
    /// 6.5 pt below the system keyboard's, so a 6 pt shortfall (430x937) would push it
    /// to 12.5 pt: it keeps its margin. A 3 pt shortfall (430x940) lands at 9.5 pt and
    /// snaps.
    func test_snapYieldsToRule1_L1() {
        let keeps = SolveLayout.make(
            screen: CGSize(width: 430, height: 937), safeArea: SolveSafeArea(top: 113, bottom: 34))
        XCTAssertEqual(keeps.boardBand.height, 424, accuracy: 0.001)
        XCTAssertEqual(keeps.deckDrop, 0)
        XCTAssertLessThanOrEqual(
            abs(keeps.letterRows[2].midY - keeps.systemBottomLetterRowEstimate), 10)

        let snaps = SolveLayout.make(
            screen: CGSize(width: 430, height: 940), safeArea: SolveSafeArea(top: 113, bottom: 34))
        XCTAssertEqual(snaps.deckDrop, 3, accuracy: 0.001)
        XCTAssertEqual(snaps.boardFrame(rows: 15, cols: 15).width, 430, accuracy: 0.001)
        XCTAssertLessThanOrEqual(
            abs(snaps.letterRows[2].midY - snaps.systemBottomLetterRowEstimate), 10)
    }

    /// The layout's own estimate of the system keyboard's bottom letter row agrees with
    /// the references above (measured on 390 and 440, derived elsewhere).
    func test_systemKeyboardEstimate_matchesTheReferences_L1() {
        for device in devices {
            XCTAssertEqual(
                layout(device).systemBottomLetterRowEstimate, device.systemBottomLetterRow,
                accuracy: 0.5, device.name)
        }
    }

    func test_budget_440x956_large_L6() {
        let l = layout(devices[5])
        XCTAssertEqual(l.deviceClass, .large)
        assertRect(l.boardFrame(rows: 15, cols: 15), 0, 122, 440, 440, "board")
        XCTAssertEqual(l.boardFrame(rows: 15, cols: 15).width / 15, 29.33, accuracy: 0.05)
        assertRect(l.clueSlot, 12, 572, 416, 76, "clue slot")
        assertRect(l.letterRows[0], 12, 658, 416, 53, "letter row 1")
        assertRect(l.letterRows[1], 12, 719, 416, 53, "letter row 2")
        assertRect(l.letterRows[2], 12, 780, 416, 53, "letter row 3")
        assertRect(l.verbRow, 12, 841, 416, 53, "verb row")
        XCTAssertEqual(956 - 34 - l.verbRow.maxY, 28, accuracy: 0.5, "below")
    }

    // MARK: - L1: hands know the keys

    func test_bottomLetterRow_sitsWithin10ptOfTheSystemKeyboards_L1() {
        for device in devices {
            let l = layout(device)
            let distance = abs(l.letterRows[2].midY - device.systemBottomLetterRow)
            XCTAssertLessThanOrEqual(
                distance, 10,
                "\(device.name) (\(device.measured ? "measured" : "derived") reference)")
        }
    }

    // MARK: - L2: clue length moves nothing

    /// The layout function's only inputs are the screen and the safe area: it takes no
    /// clue, so every frame it produces is clue-independent by construction. Pin that
    /// the result is a pure function (same inputs, identical frames), which is the
    /// whole of the rule at this level.
    func test_frames_areAFunctionOfScreenAndSafeAreaOnly_L2() {
        for device in devices {
            XCTAssertEqual(layout(device), layout(device), device.name)
        }
    }

    // MARK: - L4: chrome never covers its subject

    func test_noChromeFrameIntersectsTheBoard_L4() {
        for device in devices {
            let l = layout(device)
            for (rows, cols) in [(5, 5), (15, 15), (21, 21), (15, 16)] {
                let board = l.boardFrame(rows: rows, cols: cols)
                XCTAssertGreaterThanOrEqual(board.minY, device.safeArea.top, device.name)
                let chrome =
                    [
                        l.clueSlot, l.verbRow, l.reactionKey, l.previousKey, l.directionBar,
                        l.nextKey, l.pencilKey,
                    ]
                    + l.letterRows
                for frame in chrome {
                    XCTAssertFalse(
                        board.intersects(frame), "\(device.name) \(rows)x\(cols) \(frame)")
                }
            }
        }
    }

    // MARK: - L5: slack rises

    func test_gapsAreConstantsOf12ptOrLess_L5() {
        for device in devices {
            let l = layout(device)
            let boardToClue = l.clueSlot.minY - l.boardBand.maxY
            let clueToDeck = l.letterRows[0].minY - l.clueSlot.maxY
            XCTAssertLessThanOrEqual(boardToClue, 12, device.name)
            XCTAssertGreaterThan(boardToClue, 0, device.name)
            XCTAssertLessThanOrEqual(clueToDeck, 12, device.name)
            XCTAssertGreaterThan(clueToDeck, 0, device.name)
            // The board sits on its band's floor: a square board always meets the
            // band's bottom, so the gap under it is the constant.
            XCTAssertEqual(
                l.boardFrame(rows: 15, cols: 15).maxY, l.boardBand.maxY, accuracy: 0.001,
                device.name)
        }
    }

    /// A device off the table whose band is taller than the screen is wide (a 375x812
    /// mini-class phone): the board is width-bound, so its leftover height goes ABOVE it
    /// and the gap below stays the constant.
    func test_widthBoundBoard_putsTheSlackAboveIt_L5() {
        let l = SolveLayout.make(
            screen: CGSize(width: 375, height: 812), safeArea: SolveSafeArea(top: 104, bottom: 34))
        XCTAssertEqual(l.deviceClass, .compact)
        let board = l.boardFrame(rows: 15, cols: 15)
        XCTAssertEqual(board.width, 375, accuracy: 0.001)
        XCTAssertEqual(board.minX, 0, accuracy: 0.001)
        XCTAssertEqual(board.maxY, l.boardBand.maxY, accuracy: 0.001)
        XCTAssertGreaterThan(board.minY, l.boardBand.minY, "the slack rises above the board")
    }

    /// Height-bound: the leftover goes into equal side margins.
    func test_heightBoundBoard_centresWithEqualSideMargins_L5() {
        for device in devices {
            let l = layout(device)
            let board = l.boardFrame(rows: 15, cols: 15)
            XCTAssertEqual(board.minX, device.size.width - board.maxX, accuracy: 0.001)
        }
    }

    /// Below the legibility floor the board fills the whole band and pans inside it
    /// (the zoom model is out of scope; this keeps today's behavior).
    func test_boardBelowTheLegibilityFloor_fillsTheBand() {
        let l = layout(devices[0])
        XCTAssertEqual(l.boardFrame(rows: 25, cols: 25), l.boardBand)
    }

    // MARK: - L6: truth by construction

    func test_bandsTileTheScreenHeight_L6() {
        for device in devices {
            let bands = layout(device).bands
            XCTAssertEqual(bands.first?.range.lowerBound ?? -1, 0, accuracy: 0.001, device.name)
            XCTAssertEqual(
                bands.last?.range.upperBound ?? -1, device.size.height, accuracy: 0.001,
                device.name)
            for (above, below) in zip(bands, bands.dropFirst()) {
                XCTAssertEqual(
                    above.range.upperBound, below.range.lowerBound, accuracy: 0.001,
                    "\(device.name): \(above.name) meets \(below.name)")
                XCTAssertGreaterThanOrEqual(
                    above.range.upperBound - above.range.lowerBound, 0,
                    "\(device.name): \(above.name)")
            }
        }
    }

    // MARK: - The verb row

    func test_verbRow_keysTileTheRow_reactionUnderRebus_pencilUnderBackspace_D33() {
        for device in devices {
            let l = layout(device)
            let keys = [l.reactionKey, l.previousKey, l.directionBar, l.nextKey, l.pencilKey]
            XCTAssertEqual(keys.first?.minX ?? -1, l.verbRow.minX, accuracy: 0.001)
            XCTAssertEqual(keys.last?.maxX ?? -1, l.verbRow.maxX, accuracy: 0.001)
            for (left, right) in zip(keys, keys.dropFirst()) {
                XCTAssertEqual(right.minX - left.maxX, DeckLayout.keySpacing, accuracy: 0.001)
            }
            for key in keys {
                XCTAssertEqual(key.minY, l.verbRow.minY)
                XCTAssertEqual(key.height, l.verbRow.height)
            }
            let special = DeckLayout.specialKeyWidth(deckWidth: l.verbRow.width)
            XCTAssertEqual(l.reactionKey.width, special, accuracy: 0.001, "under REBUS")
            XCTAssertEqual(
                l.previousKey.width, special * DeckLayout.verbArrowRatio, accuracy: 0.001)
            XCTAssertEqual(l.nextKey.width, l.previousKey.width, accuracy: 0.001)
            XCTAssertEqual(l.pencilKey.width, special, accuracy: 0.001, "under backspace")
            XCTAssertEqual(l.pencilKey.maxX, l.letterRows[2].maxX, accuracy: 0.001)
        }
    }

    /// The verb row's frames per class (owner, 2026-12-06: "make the left and right
    /// arrows wider, and shrink the space bar"). The reaction key's frame is the one it
    /// had before (x 12, the specials' width); previous and next are 1.7 of it; the bar
    /// takes the rest. x and width only: y and height are the class's verb row.
    func test_verbRow_framesPerClass_arrowsAt1_7ReactionKeys_pencilFromTheBar_D33() {
        let expected: [(Int, [(CGFloat, CGFloat)])] = [
            // compact, 375: reaction and pencil 47.55, arrows 80.84, bar 70.23
            (
                0,
                [
                    (12, 47.55), (65.55, 80.835), (152.385, 70.23), (228.615, 80.835),
                    (315.45, 47.55),
                ]
            ),
            // standard, 390: reaction and pencil 49.8, arrows 84.66, bar 73.08
            (
                1,
                [(12, 49.8), (67.8, 84.66), (158.46, 73.08), (237.54, 84.66), (328.2, 49.8)]
            ),
            // large, 440: reaction and pencil 57.3, arrows 97.41, bar 82.58
            (
                5,
                [(12, 57.3), (75.3, 97.41), (178.71, 82.58), (267.29, 97.41), (370.7, 57.3)]
            ),
        ]
        for (index, frames) in expected {
            let l = layout(devices[index])
            let keys = [l.reactionKey, l.previousKey, l.directionBar, l.nextKey, l.pencilKey]
            for (key, frame) in zip(keys, frames) {
                XCTAssertEqual(key.minX, frame.0, accuracy: 0.001, devices[index].name)
                XCTAssertEqual(key.width, frame.1, accuracy: 0.001, devices[index].name)
                XCTAssertEqual(key.minY, l.verbRow.minY)
                XCTAssertEqual(key.height, l.verbRow.height)
            }
        }
    }

    /// The reaction key's frame is the one 17.1 shipped: x at the inset, the specials'
    /// width (47.6 / 49.8 / 57.3), the verb row's y and height.
    func test_verbRow_reactionKeyFrameIsUnchanged() {
        let widths: [Int: CGFloat] = [0: 47.55, 1: 49.8, 5: 57.3]
        for (index, width) in widths {
            let l = layout(devices[index])
            XCTAssertEqual(l.reactionKey.minX, 12)
            XCTAssertEqual(l.reactionKey.minY, l.verbRow.minY)
            XCTAssertEqual(l.reactionKey.height, l.verbRow.height)
            XCTAssertEqual(l.reactionKey.width, width, accuracy: 1e-9)
            XCTAssertEqual(
                l.reactionKey.width, DeckLayout.specialKeyWidth(deckWidth: l.verbRow.width))
        }
    }

    // MARK: - The fan in the verb row

    /// The open fan takes the row from previous to the trailing edge, the pencil key's
    /// place included (the pencil key steps aside while the fan stands), never the
    /// reaction key's and never anything above the verb row: the board and the letter
    /// rows stay clear.
    func test_fanSlots_fillTheVerbKeysSpanInPlace_D33() {
        for device in devices {
            let l = layout(device)
            let slots = l.fanSlots(count: 5)
            XCTAssertEqual(slots.count, 5)
            XCTAssertEqual(slots.first?.minX ?? -1, l.previousKey.minX, accuracy: 0.001)
            XCTAssertEqual(slots.last?.maxX ?? -1, l.pencilKey.maxX, accuracy: 0.001)
            for slot in slots {
                XCTAssertEqual(slot.minY, l.verbRow.minY)
                XCTAssertEqual(slot.height, l.verbRow.height)
                XCTAssertFalse(slot.intersects(l.reactionKey))
                XCTAssertGreaterThanOrEqual(slot.width, 44, "the touch floor")
            }
            for (left, right) in zip(slots, slots.dropFirst()) {
                XCTAssertEqual(right.minX - left.maxX, DeckLayout.keySpacing, accuracy: 0.001)
            }
        }
    }

    /// The fan's slots are the ones 17.1b shipped, whatever the closed widths: the span
    /// from the reaction key's gap to the row's end, five equal keys (54.69 / 57.24 /
    /// 65.74 pt), so the hold-slide's geometry never moved.
    func test_fanSlots_geometryIsUnchangedByTheVerbRowProportions() {
        let expected: [(Int, CGFloat, CGFloat)] = [
            (0, 65.55, 54.69), (1, 67.8, 57.24), (5, 75.3, 65.74),
        ]
        for (index, minX, width) in expected {
            let slots = layout(devices[index]).fanSlots(count: 5)
            for (slot, rect) in slots.enumerated() {
                XCTAssertEqual(
                    rect.minX, minX + CGFloat(slot) * (width + 6), accuracy: 0.001,
                    devices[index].name)
                XCTAssertEqual(rect.width, width, accuracy: 0.001, devices[index].name)
            }
        }
    }

    func test_fanSlot_hitTest_mapsTheFingerToTheSlotUnderIt() {
        let l = layout(devices[1])
        let slots = l.fanSlots(count: 5)
        for (index, slot) in slots.enumerated() {
            XCTAssertEqual(l.fanSlot(at: CGPoint(x: slot.midX, y: slot.midY), count: 5), index)
        }
        // On the reaction key itself: no slot (the release there is the tap fallback).
        XCTAssertNil(
            l.fanSlot(at: CGPoint(x: l.reactionKey.midX, y: l.reactionKey.midY), count: 5))
        // Past the trailing edge within the slack: still the last slot.
        XCTAssertEqual(
            l.fanSlot(at: CGPoint(x: l.verbRow.maxX + 6, y: l.verbRow.midY), count: 5), 4)
        // Well above the row (on the letters): off the fan.
        XCTAssertNil(
            l.fanSlot(
                at: CGPoint(x: slots[2].midX, y: l.verbRow.minY - SolveLayout.fanHoldSlack - 1),
                count: 5))
    }

    // MARK: - The fan's re-division (17.1b)

    /// The reaction key never moves (design/solve/UX.md): the verb row's frames, read
    /// by the render in both fan states, carry the identical key.
    func test_verbRowFrames_reactionKeyIsIdenticalOpenAndClosed() {
        for device in devices {
            let l = layout(device)
            let closed = l.verbRowFrames(fanOpen: false, count: 5)
            let open = l.verbRowFrames(fanOpen: true, count: 5)
            XCTAssertEqual(closed.reactionKey, open.reactionKey, device.name)
            XCTAssertEqual(open.reactionKey, l.reactionKey, device.name)
        }
    }

    /// Closed, the row's pieces ARE the verb keys: the first is previous, the last is
    /// next, and every middle piece rides inside the direction bar, so the bar is one
    /// surface that divides on open. Open, the pieces are the fan's equal slots.
    func test_verbRowFrames_closedPiecesAreTheVerbKeys_openPiecesAreTheSlots_D33() {
        for device in devices {
            let l = layout(device)
            let closed = l.verbRowFrames(fanOpen: false, count: 5).pieces
            XCTAssertEqual(
                closed, [l.previousKey, l.directionBar, l.directionBar, l.directionBar, l.nextKey],
                device.name)
            XCTAssertEqual(
                l.verbRowFrames(fanOpen: true, count: 5).pieces, l.fanSlots(count: 5), device.name)
        }
    }

    /// Nothing in the re-division leaves the verb row or touches the key, in either
    /// state: the fan never covers the board or the letter rows.
    func test_verbRowFrames_stayInTheRowAndClearOfTheKey() {
        for device in devices {
            let l = layout(device)
            for open in [false, true] {
                for piece in l.verbRowFrames(fanOpen: open, count: 5).pieces {
                    XCTAssertEqual(piece.minY, l.verbRow.minY, device.name)
                    XCTAssertEqual(piece.maxY, l.verbRow.maxY, device.name)
                    XCTAssertGreaterThanOrEqual(
                        piece.minX - l.reactionKey.maxX, DeckLayout.keySpacing - 0.001,
                        device.name)
                    XCTAssertLessThanOrEqual(piece.maxX, l.verbRow.maxX + 0.001, device.name)
                }
            }
        }
    }

    /// The bar's face belongs to the centre piece. Since the pencil key took the row's
    /// trailing end, the fan's span runs past the bar's centre, so the centre slot no
    /// longer shares it: the face holds its closed centre by its own offset while the
    /// glass divides (ReactionKeyFan, VerbRowPiece.verbFaceOffset), as the chevrons do.
    func test_verbRowFrames_centrePieceCarriesTheBar_D33() {
        XCTAssertEqual(
            SolveLayout.closedVerbKey(piece: 0, count: 5), .previousClue)
        XCTAssertNil(SolveLayout.closedVerbKey(piece: 1, count: 5))
        XCTAssertEqual(SolveLayout.closedVerbKey(piece: 2, count: 5), .direction)
        XCTAssertNil(SolveLayout.closedVerbKey(piece: 3, count: 5))
        XCTAssertEqual(SolveLayout.closedVerbKey(piece: 4, count: 5), .nextClue)
        for device in devices {
            let l = layout(device)
            XCTAssertEqual(
                l.verbRowFrames(fanOpen: false, count: 5).pieces[2], l.directionBar, device.name)
        }
    }

    // MARK: - The deck's entrance (17.1b)

    /// The instrument rises the way the system keyboard does: by exactly the distance
    /// from the deck's top edge to the screen's bottom edge, so its first frame sits
    /// just below the screen and nothing travels farther than the keyboard would.
    func test_deckRise_startsTheDeckJustBelowTheScreen() {
        for device in devices {
            let l = layout(device)
            XCTAssertEqual(l.letterRows[0].minY + l.deckRise, device.size.height, device.name)
            XCTAssertGreaterThan(l.deckRise, l.deck.height, device.name)
        }
    }

    func test_reactionKey_hitTestIncludesASmallSlack() {
        let l = layout(devices[1])
        XCTAssertTrue(l.isOnReactionKey(CGPoint(x: l.reactionKey.midX, y: l.reactionKey.midY)))
        XCTAssertTrue(
            l.isOnReactionKey(CGPoint(x: l.reactionKey.minX - 4, y: l.reactionKey.minY - 4)))
        XCTAssertFalse(
            l.isOnReactionKey(CGPoint(x: l.directionBar.midX, y: l.directionBar.midY)))
    }

    // MARK: - The board's camera window

    /// The grid's viewport runs from the screen's top edge to the board band's floor,
    /// and its standing occlusion leaves exactly the board's frame as the window, so a
    /// fitting board lands on the frame the layout gives it (L2: no clue input).
    func test_gridWindow_isTheBoardFrame() {
        for device in devices {
            let l = layout(device)
            let viewport = l.gridViewport
            XCTAssertEqual(viewport.minY, 0)
            XCTAssertEqual(viewport.maxY, l.boardBand.maxY)
            XCTAssertEqual(viewport.width, device.size.width)
            let occlusion = l.gridOcclusion(rows: 15, cols: 15)
            let board = l.boardFrame(rows: 15, cols: 15)
            XCTAssertEqual(occlusion.top, board.minY, accuracy: 0.001)
            XCTAssertEqual(occlusion.bottom, 0)
            let camera = GridCamera.initial(
                viewport: viewport.size, rows: 15, cols: 15, occlusion: occlusion)
            let side = GridModule.unit * 15 * camera.scale
            XCTAssertEqual(camera.offset.y, board.minY, accuracy: 0.01, device.name)
            XCTAssertEqual(camera.offset.x, board.minX, accuracy: 0.01, device.name)
            XCTAssertEqual(side, board.width, accuracy: 0.01, device.name)
        }
    }
}
