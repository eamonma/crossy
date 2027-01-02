// A call to the room while the board is stepped back from, and somebody's place is pressed (Around/).

#if canImport(AppKit)
    import AppKit
    import CrossyProtocol
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class FlareAroundTests: XCTestCase {
        private let slot = SolveLayout.make(
            screen: FinishedRoomRig.Phone.se.size, safeArea: FinishedRoomRig.Phone.se.safe, textSize: SlotTextSize(.large)
        ).clueSlot

        private func words(_ rig: AroundRoomRig) -> Data? {
            rig.picture(scale: 1).cgImage?.cropping(to: slot.insetBy(dx: 8, dy: 4).integral)
                .flatMap { NSBitmapImageRep(cgImage: $0).tiffRepresentation }
        }

        /// A call to the word the reader is in has nothing to offer, and gives the clue's place up at once. The
        /// person who is pressed has it then, and the bar is never empty.
        func test_F12_aCallToTheReadersOwnWord_leavesThePressedPersonTheirLine() async {
            let plain = AroundRoomRig(3, isStill: true)
            await plain.away()
            plain.around.pick("p2")
            for _ in 0..<30 { await plain.frame() }
            let rig = AroundRoomRig(3, isStill: true)
            await rig.away()
            rig.store.receive(.flare(FlareNotice(userId: "p1", cell: 1, direction: .across)))
            rig.around.pick("p2")
            for _ in 0..<30 { await rig.frame() }
            XCTAssertNotEqual(
                rig.picture(scale: 1).tiffRepresentation, plain.picture(scale: 1).tiffRepresentation, "the call is marked")
            XCTAssertEqual(words(rig), words(plain))
        }
    }
#endif
