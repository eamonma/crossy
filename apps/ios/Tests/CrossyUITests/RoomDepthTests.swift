// How deep a room goes on the main thread's stack. A device gives that thread 1 MB and no more, and a room that goes
// past it ends the app as it opens. A simulator and a Mac give 8 MB, so nothing else here would show it.
//
// The stack is filled with one word, a room comes up, and the lowest word that is not that one any more is how deep it
// went. A build with no optimization, as this is, goes about twice as deep as the app's own.

#if canImport(AppKit)
    import Foundation
    import XCTest

    @testable import CrossyUI

    /// The main thread's stack, which grows down.
    @MainActor
    enum MainStack {
        private static let word: UInt64 = 0x0FF0_6996_3CC3_5AA5
        /// More than any room may take, and well inside what a Mac gives.
        private static let painted = 4 << 20
        private static var top: UInt { UInt(bitPattern: pthread_get_stackaddr_np(pthread_self())) }

        private static func words(below address: UInt) -> UnsafeMutableBufferPointer<UInt64> {
            let from = (top - UInt(painted)) & ~7
            return UnsafeMutableBufferPointer(
                start: UnsafeMutablePointer(bitPattern: from), count: Int(address - from) / 8)
        }

        /// Under this function's own frame, and what it calls to do it.
        @inline(never) static func paint() {
            var here: UInt8 = 0
            let address = withUnsafePointer(to: &here) { UInt(bitPattern: $0) }
            let free = words(below: (address - 16_384) & ~7)
            free.baseAddress.map { memset_pattern8($0, [word], free.count * 8) }
        }

        /// The most that was in use since, in bytes.
        @inline(never) static func deepest() -> Int {
            let all = words(below: top & ~7)
            return (all.count - (all.firstIndex { $0 != word } ?? all.count)) * 8
        }
    }

    @MainActor
    final class RoomDepthTests: XCTestCase {
        /// A device's main thread has 1,008 KB. Half of it is the room's, in the deepest build there is of it.
        private static let most = 504

        private func check(_ name: String, _ room: () async -> Any) async {
            MainStack.paint()
            let rig = await room()
            let deep = MainStack.deepest() >> 10
            print("DEPTH \(deep) KB \(name)")
            XCTAssertLessThan(deep, Self.most, "\(name) goes \(deep) KB down the main thread's stack (RoomPart)")
            withExtendedLifetime(rig) {}
        }

        func test_aRoomGoesNoDeeperThanHalfOfADevicesStack() async {
            for phone in [AskRoomRig.Phone.se, .proMax] {
                await check("a room on \(phone.name)") { await AskRoomRig(on: phone).settled() }
            }
            for phone in [AskRoomRig.Phone.pad, .padUpright] {
                for layout in WideLayout.all {
                    await check("\(layout.id) on \(phone.name)") { await AskRoomRig(on: phone, wide: layout).settled() }
                }
            }
            await check("a room that is watched") { await AskRoomRig(role: .spectator).settled() }
            await check("a finished room") { await FinishedRoomRig().settled() }
            await check("a finished room with less motion") { await FinishedRoomRig(isStill: true).settled() }
            await check("a finished room for who came later") { await FinishedRoomRig(isLater: true).settled() }
        }

        /// The measure itself: what is known to be used is found.
        func test_theMeasureFindsWhatWasUsed() {
            /// A frame of a little over 1 KB, so many times over.
            @inline(never) func use(_ frames: Int) -> Int {
                withUnsafeTemporaryAllocation(byteCount: 1024, alignment: 16) { room in
                    room.initializeMemory(as: UInt8.self, repeating: 1)
                    return frames > 1 ? use(frames - 1) + Int(room[0]) : 1
                }
            }
            MainStack.paint()
            let before = MainStack.deepest()
            XCTAssertEqual(use(600), 600)
            XCTAssertGreaterThan(MainStack.deepest() - before, 500 << 10)
        }
    }
#endif
