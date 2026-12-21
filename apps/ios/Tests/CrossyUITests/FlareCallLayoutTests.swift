// The call key at the end of the reaction row (design/solve/FLARE.md F1; design/solve/UX.md,
// the reaction key and its fan). While the fan stands for a seated player in an ongoing game,
// the row re-divides into the five emoji keys and, past a wider gap, a round call key at the
// row's trailing end, under backspace. Nothing leaves the verb row, the reaction key never
// moves, and every emoji key keeps the 44 pt touch floor on every phone.

import CoreGraphics
import XCTest

@testable import CrossyUI

final class FlareCallLayoutTests: XCTestCase {
    private let devices: [(CGSize, SolveSafeArea)] = [
        (CGSize(width: 375, height: 667), SolveSafeArea(top: 64, bottom: 0)),
        (CGSize(width: 390, height: 844), SolveSafeArea(top: 101, bottom: 34)),
        (CGSize(width: 402, height: 874), SolveSafeArea(top: 116, bottom: 34)),
        (CGSize(width: 393, height: 852), SolveSafeArea(top: 113, bottom: 34)),
        (CGSize(width: 430, height: 932), SolveSafeArea(top: 113, bottom: 34)),
        (CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
    ]

    private func layouts() -> [SolveLayout] {
        devices.map { SolveLayout.make(screen: $0.0, safeArea: $0.1) }
    }

    func test_theCallKeyIsARoundKeyAtTheRowsTrailingEnd_F1() {
        for l in layouts() {
            let call = l.callKey
            XCTAssertEqual(call.width, call.height, accuracy: 0.001, "round")
            XCTAssertEqual(call.height, l.verbRow.height, accuracy: 0.001)
            XCTAssertEqual(call.minY, l.verbRow.minY, accuracy: 0.001)
            XCTAssertEqual(call.maxX, l.verbRow.maxX, accuracy: 0.001)
            XCTAssertGreaterThanOrEqual(call.minX, l.pencilKey.minX - 1, "under backspace")
        }
    }

    func test_theEmojiKeysStopShortOfTheCallKeyByAWiderGap_F1() {
        for l in layouts() {
            let slots = l.fanSlots(count: 5, withCall: true)
            XCTAssertEqual(slots.count, 5)
            XCTAssertEqual(slots.first!.minX, l.previousKey.minX, accuracy: 0.001)
            let gap = l.callKey.minX - slots.last!.maxX
            XCTAssertEqual(gap, SolveLayout.callGap, accuracy: 0.001)
            XCTAssertGreaterThan(gap, DeckLayout.keySpacing, "set apart, never a sixth emoji")
            for (left, right) in zip(slots, slots.dropFirst()) {
                XCTAssertEqual(right.minX - left.maxX, DeckLayout.keySpacing, accuracy: 0.001)
            }
            for slot in slots {
                XCTAssertGreaterThanOrEqual(slot.width, 44, "the touch floor")
                XCTAssertFalse(slot.intersects(l.callKey))
                XCTAssertFalse(slot.intersects(l.reactionKey))
            }
        }
    }

    func test_withoutTheCallTheFanIsUnchanged_F2() {
        for l in layouts() {
            XCTAssertEqual(l.fanSlots(count: 5, withCall: false), l.fanSlots(count: 5))
            XCTAssertEqual(
                l.verbRowFrames(fanOpen: true, count: 5, withCall: false),
                l.verbRowFrames(fanOpen: true, count: 5))
        }
    }

    func test_theOpenRowReadsTheCallAwareSlots_F1() {
        for l in layouts() {
            XCTAssertEqual(
                l.verbRowFrames(fanOpen: true, count: 5, withCall: true).pieces,
                l.fanSlots(count: 5, withCall: true))
            XCTAssertEqual(
                l.verbRowFrames(fanOpen: false, count: 5, withCall: true),
                l.verbRowFrames(fanOpen: false, count: 5), "closed, the verb keys stand as ever")
        }
    }

    func test_aFingerOnTheCallKeyIsOnNoEmoji_andTheEmojiStillHitTest_F1_F3() {
        for l in layouts() {
            let call = CGPoint(x: l.callKey.midX, y: l.callKey.midY)
            XCTAssertNil(l.fanSlot(at: call, count: 5, withCall: true))
            XCTAssertTrue(l.isOnCallKey(call))
            XCTAssertFalse(
                l.isOnCallKey(CGPoint(x: l.reactionKey.midX, y: l.reactionKey.midY)))
            for (index, slot) in l.fanSlots(count: 5, withCall: true).enumerated() {
                XCTAssertEqual(
                    l.fanSlot(at: CGPoint(x: slot.midX, y: slot.midY), count: 5, withCall: true),
                    index)
                XCTAssertFalse(l.isOnCallKey(CGPoint(x: slot.midX, y: slot.midY)))
            }
        }
    }
}
