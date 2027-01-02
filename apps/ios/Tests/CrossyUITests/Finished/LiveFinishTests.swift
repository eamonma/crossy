// The finish of a room that was solved while this phone watched: what comes when (design/post-game/ENDGAME.md section 3,
// section 5.9 and ruling 52).

#if canImport(AppKit)
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class LiveFinishTests: XCTestCase {
        /// Which of the two the server says first. Neither order is in anybody's hands.
        private enum First: CaseIterable { case reads, answer }

        /// Nothing says who has a title before the titles are given: the clue list, which the bar opens while the board
        /// blooms, would.
        func test_theTitlesAreGivenBeforeAnythingSaysThem_whateverTheServerSaysFirst() async {
            for first in First.allCases {
                let rig = LiveFinishRig(hasEnding: true)
                for _ in 0..<10 { await rig.frame() }
                rig.finish()
                for _ in 0..<10 { await rig.frame() }
                await (first == .reads ? rig.reads : rig.answer).open()
                if first == .reads { await rig.until("both reads are in") { rig.readsGiven == 1 } }
                for _ in 0..<10 { await rig.frame() }
                await (first == .reads ? rig.answer : rig.reads).open()
                await rig.until("the titles, \(first) first") { rig.hasCeremony || rig.credits != nil }
                XCTAssertNil(rig.credits, "said before they were given, with the \(first) first")
                await rig.until("their ceremony, \(first) first") { rig.hasCeremony }
                XCTAssertEqual(rig.plays, 1)
                XCTAssertEqual(rig.thuds, 1)
                rig.close()
            }
        }

        /// With who was right first on its way for good, the endgame never has the board. The bisque over it fires all the
        /// same, and the room is not left with a board of nobody's colour.
        func test_theBoardIsFired_whereTheAnalysisNeverComes() async {
            let rig = LiveFinishRig(hasEnding: true, hasAnalysis: true)
            for _ in 0..<10 { await rig.frame() }
            rig.finish()
            for _ in 0..<10 { await rig.frame() }
            await rig.reads.open()
            await rig.until("both reads are in") { rig.readsGiven == 1 }
            for _ in 0..<10 { await rig.frame() }
            await rig.answer.open()
            await rig.until("fired") { rig.isFired }
            XCTAssertFalse(rig.hasCeremony)
            rig.close()
        }

        /// They heard the last letter land. What a snapshot says after it, which is not whose letter was last, takes
        /// nothing of that back.
        func test_aLineLostWhileTheFinishWaits_takesNothingFromIt_INV3() async {
            let rig = LiveFinishRig(hasEnding: true)
            for _ in 0..<10 { await rig.frame() }
            rig.finish()
            await rig.until("it has asked") { rig.asked.ending == 1 }
            rig.store.connectionLost()
            for _ in 0..<5 { await rig.frame() }
            rig.welcome(isFinished: true)
            for _ in 0..<5 { await rig.frame() }
            XCTAssertEqual(rig.plays, 0, "it still waits")
            await rig.reads.open()
            await rig.answer.open()
            await rig.until("the titles") { rig.hasCeremony }
            XCTAssertEqual(rig.plays, 1)
            XCTAssertEqual(rig.thuds, 1)
            rig.close()
        }

        func test_inARoomWithNoEndingToAskFor_theSame() async {
            let rig = LiveFinishRig(hasEnding: false)
            await rig.reads.open()
            for _ in 0..<10 { await rig.frame() }
            rig.finish()
            await rig.until("the titles") { rig.hasCeremony || rig.credits != nil }
            XCTAssertNil(rig.credits)
            XCTAssertEqual(rig.plays, 1)
            rig.close()
        }
    }
#endif
