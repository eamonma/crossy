// Crosstopher on the board of a whole room: when a black square opens its eyes, and that it is one again
// (vectors/crosstopher/finish-wake.json and milestone-wake.json have which square, and his beats).

#if canImport(AppKit)
    import AppKit
    import CrossyProtocol
    import CrossyStore
    import XCTest

    @testable import CrossyUI

    @MainActor
    extension AskRoomRig {
        /// A letter of somebody's lands, as the server sends it.
        func lands(_ letter: String, in cell: Int, by who: String = "ana") {
            store.receive(
                .cellSet(
                    CellSetMessage(
                        seq: store.seq + 1, cell: cell, value: letter, by: who, commandId: "c\(cell)", at: Self.time())))
        }

        func completes() {
            store.receive(
                .gameCompleted(
                    GameCompletedMessage(
                        seq: store.seq + 1, at: Self.time(),
                        stats: Stats(solveTimeSeconds: 60, totalEvents: 1, participantCount: 2, checkCount: 0))))
        }

        /// Whether a black square is no more than that: eyes are light, and nothing else on it is.
        func isAsleep(_ block: Int) -> Bool {
            let (image, area) = (pixels(scale: 1), square(block).insetBy(dx: 3, dy: 3))
            for x in Int(area.minX)..<Int(area.maxX) {
                for y in Int(area.minY)..<Int(area.maxY) where (image.colorAt(x: x, y: y)?.brightnessComponent ?? 0) > 0.5 {
                    return false
                }
            }
            return true
        }
    }

    @MainActor
    final class WakeHeldTests: XCTestCase {
        private func room(isStill: Bool = false) async -> AskRoomRig {
            await AskRoomRig(roster: AskRoomRig.roster(here: ["me", "ana"]), isStill: isStill).settled()
        }

        /// The square beside the last letter.
        private func beside(_ cell: Int, in rig: AskRoomRig) throws -> Int {
            try XCTUnwrap(FinishWakeChooser.block(cols: rig.puzzle.cols, blocks: rig.puzzle.blocks, beside: cell))
        }

        /// For a while in which he would have been up. A fleck of confetti is light too, and is soon past.
        private func sleepsOn(_ rig: AskRoomRig, _ block: Int, underConfetti: Bool = false) async {
            let from = Date()
            var dark = from
            while Date().timeIntervalSince(from) < 1.8 {
                let isAsleep = rig.isAsleep(block)
                if isAsleep { dark = Date() }
                XCTAssertTrue(isAsleep || underConfetti && Date().timeIntervalSince(dark) < 0.6)
                await rig.frame()
            }
        }

        func test_theLastLetterWakesTheSquareBesideIt_once_andItIsASquareAgain_INV3() async throws {
            let rig = await room()
            let block = try beside(3, in: rig)
            XCTAssertTrue(rig.isAsleep(block))
            rig.lands("T", in: 3)
            rig.completes()
            await rig.until("awake") { !rig.isAsleep(block) }
            let from = Date()
            await rig.until("asleep") { rig.isAsleep(block) }
            XCTAssertGreaterThan(Date().timeIntervalSince(from), 5, "he looks for about seven seconds")
            rig.store.connectionLost()
            await rig.frame()
            rig.comesBack(to: nil, status: .completed)
            await sleepsOn(rig, block)
        }

        func test_heSleepsThroughAFinishNobodySaw_andWithLessMotion_INV3() async throws {
            let missed = await room()
            let block = try beside(3, in: missed)
            missed.lands("T", in: 3)
            missed.store.connectionLost()
            await missed.frame()
            missed.comesBack(to: nil, status: .completed)
            await sleepsOn(missed, block, underConfetti: true)
            let still = await room(isStill: true)
            still.lands("T", in: 3)
            still.completes()
            await sleepsOn(still, block)
        }

        /// Half way, the square next to the word that was just finished looks at it for a second.
        func test_halfTheBoard_andHeGlancesAtTheWordThatDidIt() async throws {
            for isStill in [false, true] {
                let rig = await room(isStill: isStill)
                var watch = MilestoneWatch(
                    cols: rig.puzzle.cols, rows: rig.puzzle.rows, blocks: rig.puzzle.blocks,
                    filled: rig.store.filled(in: rig.puzzle))
                var glance: MilestoneGlance?
                for cell in rig.clues.across.flatMap(\.cells) where glance == nil && rig.store.renderValue(cell) == nil {
                    rig.lands("E", in: cell)
                    glance = watch.step(cell: cell, filled: true, reduce: false)
                }
                let block = try XCTUnwrap(glance?.block)
                guard !isStill else {
                    await sleepsOn(rig, block)
                    continue
                }
                await rig.until("awake") { !rig.isAsleep(block) }
                await rig.until("asleep") { rig.isAsleep(block) }
            }
        }
    }
#endif
