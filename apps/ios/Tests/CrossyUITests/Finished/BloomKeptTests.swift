// The bloom of a finish seen live, whichever of what it waits for comes last.

#if canImport(AppKit)
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class BloomKeptTests: XCTestCase {
        /// A room of the app that solves its puzzle, with everything it waits for held.
        private func finished() async -> LiveFinishRig {
            let rig = LiveFinishRig(hasEnding: true, hasAnalysis: true)
            for _ in 0..<10 { await rig.frame() }
            rig.finish()
            await rig.until("it has asked") { rig.asked.log == 1 && rig.asked.analysis == 1 && rig.asked.ending == 1 }
            await rig.reads.open()
            await rig.until("its log and its titles") { rig.readsGiven == 1 }
            for _ in 0..<5 { await rig.frame() }
            return rig
        }

        /// The titles take the board once it has bloomed, so they never come sooner than a bloom is long.
        private func blooms(_ rig: LiveFinishRig, since at: Date, _ what: String) async {
            await rig.until("the titles") { rig.hasCeremony }
            XCTAssertGreaterThan(Date().timeIntervalSince(at), MosaicEnvelope.duration, "\(what): no bloom")
            XCTAssertEqual(rig.plays, 1, what)
            XCTAssertEqual(rig.thuds, 1, what)
            XCTAssertEqual(rig.ceremonies, 1, what)
            rig.close()
        }

        func test_INV3_theColoursAndTheEndOfTheWaitInOnePass_stillBloom() async {
            let rig = await finished()
            let at = Date()
            rig.together { await rig.analysis.open() } and: { await rig.answer.open() }
            await blooms(rig, since: at, "together")
        }

        func test_INV3_theColoursBeforeTheEndOfTheWait_bloom() async {
            let rig = await finished()
            await rig.analysis.open()
            for _ in 0..<10 { await rig.frame() }
            XCTAssertFalse(rig.hasCeremony)
            let at = Date()
            await rig.answer.open()
            await blooms(rig, since: at, "the colours first")
        }

        func test_INV3_theColoursAfterTheEndOfTheWait_bloom() async {
            let rig = await finished()
            await rig.answer.open()
            for _ in 0..<10 { await rig.frame() }
            XCTAssertFalse(rig.hasCeremony)
            let at = Date()
            await rig.analysis.open()
            await blooms(rig, since: at, "the colours last")
        }
    }
#endif
