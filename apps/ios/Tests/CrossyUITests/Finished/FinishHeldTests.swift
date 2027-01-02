// Each way into a finished room, whole: the finish is heard once and felt once, and its titles have their ceremony once,
// or none of it happens at all (INV-3; design/post-game/ENDGAME.md sections 3 and 5.9). The same table is the Android
// room's LiveFinishTests. Which of two answers comes first is LiveFinishTests' and BloomKeptTests' here.

#if canImport(AppKit)
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class FinishHeldTests: XCTestCase {
        private struct Given: Equatable {
            var heard = 0
            var felt = 0
            var ceremonies = 0
        }
        private func given(_ rig: LiveFinishRig) -> Given {
            Given(heard: rig.plays, felt: rig.thuds, ceremonies: rig.ceremonies)
        }

        private func opened(_ rig: LiveFinishRig) async -> LiveFinishRig {
            for _ in 0..<10 { await rig.frame() }
            return rig
        }

        func test_INV3_aRoomOpenedFinished_givesNothing() async {
            let rig = LiveFinishRig(hasEnding: true, hasAnalysis: true, isSaidToBeOver: true)
            await rig.reads.open()
            await rig.answer.open()
            await rig.analysis.open()
            rig.welcome(isFinished: true)
            await rig.until("its titles are said") { rig.credits != nil }
            for _ in 0..<30 { await rig.frame() }
            XCTAssertEqual(given(rig), Given())
            rig.close()
        }

        /// The room never says whether there is an ending, and the finish goes on without it.
        func test_INV3_anEndingThatNeverComes_holdsTheFinishForAWhile() async {
            let rig = await opened(LiveFinishRig(hasEnding: true, late: 700))
            await rig.reads.open()
            rig.finish()
            let at = Date()
            await rig.until("it is heard") { rig.plays > 0 }
            XCTAssertGreaterThan(Date().timeIntervalSince(at), 0.65)
            await rig.until("the ceremony") { rig.hasCeremony }
            await rig.answer.open()
            for _ in 0..<30 { await rig.frame() }
            XCTAssertEqual(given(rig), Given(heard: 1, felt: 1, ceremonies: 1))
            rig.close()
        }

        func test_INV3_aLineLostWhileTheFinishPlays_playsNothingTwice() async {
            let rig = await opened(LiveFinishRig(hasEnding: true))
            await rig.reads.open()
            await rig.answer.open()
            rig.finish()
            await rig.until("the ceremony") { rig.hasCeremony }
            rig.store.connectionLost()
            for _ in 0..<20 { await rig.frame() }
            rig.welcome(isFinished: true)
            for _ in 0..<20 { await rig.frame() }
            XCTAssertTrue(rig.hasCeremony, "it goes on")
            await rig.until("its end") { !rig.hasCeremony && rig.credits != nil }
            for _ in 0..<30 { await rig.frame() }
            XCTAssertEqual(given(rig), Given(heard: 1, felt: 1, ceremonies: 1))
            rig.close()
        }

        /// The finish came with a snapshot: this phone was there, and nobody heard the last letter land. It is felt and not
        /// heard, and a ceremony that every other screen has had is not given again.
        func test_INV3_aFinishFoundLongAfterIt_isFeltAndNotHeard() async {
            let rig = await opened(LiveFinishRig(hasEnding: true))
            rig.store.connectionLost()
            await rig.frame()
            await rig.reads.open()
            await rig.answer.open()
            rig.welcome(isFinished: true)
            await rig.until("its titles are said") { rig.credits != nil }
            XCTAssertEqual(given(rig), Given(felt: 1))
            rig.close()
        }

        /// They left while it played. It is over for them.
        func test_INV3_whoeverLeavesInTheMiddle_comesBackToAFinishedRoom() async {
            let rig = await opened(LiveFinishRig(hasEnding: true))
            await rig.reads.open()
            await rig.answer.open()
            rig.finish()
            await rig.until("the ceremony") { rig.hasCeremony }
            rig.comesBack()
            await rig.until("its titles are said") { rig.credits != nil }
            for _ in 0..<30 { await rig.frame() }
            XCTAssertEqual(given(rig), Given(heard: 1, felt: 1, ceremonies: 1))
            rig.close()
        }

        func test_INV3_withLessMotion_theFinishIsHeardAndFeltAsEver() async {
            let rig = await opened(LiveFinishRig(hasEnding: true, isStill: true))
            await rig.reads.open()
            await rig.answer.open()
            rig.finish()
            await rig.until("the ceremony") { rig.hasCeremony }
            XCTAssertEqual(given(rig), Given(heard: 1, felt: 1, ceremonies: 1))
            rig.close()
        }

        /// The TV plays the piece for everybody and has the names to say.
        func test_INV3_withATVInTheRoom_theFinishIsFeltHereAndHeardThere() async {
            let rig = await opened(LiveFinishRig(hasEnding: true, screens: 1))
            await rig.reads.open()
            await rig.answer.open()
            rig.finish()
            await rig.until("the ceremony") { rig.hasCeremony }
            XCTAssertNil(rig.credits, "nobody is named before the TV does")
            XCTAssertEqual(given(rig), Given(felt: 1, ceremonies: 1))
            rig.close()
        }

        // MARK: What is drawn of it

        /// Where there is no finished page the board blooms in the open, and keeps its colours.
        func test_theBoardTakesTheColoursOfWhoeverWasRightFirst_onceThatIsKnown_andKeepsThem() async {
            let rig = await opened(LiveFinishRig(hasEnding: false, hasAnalysis: true, hasPage: false))
            XCTAssertLessThan(rig.tinted(), 40, "a solve is in ink, but for the word that is open")
            rig.finish()
            await rig.until("it is heard") { rig.plays == 1 }
            for _ in 0..<20 { await rig.frame() }
            XCTAssertLessThan(rig.tinted(), 40, "not yet known")
            await rig.analysis.open()
            await rig.until("in colour") { rig.tinted() > 150 }
            let from = Date()
            while Date().timeIntervalSince(from) < MosaicEnvelope.duration + 0.5 { await rig.frame() }
            XCTAssertGreaterThan(rig.tinted(), 150)
            rig.close()
        }

        func test_withNobodyToAskWhoWasRightFirst_theBoardTakesItsWritersColours() async {
            let rig = await opened(LiveFinishRig(hasEnding: false, hasPage: false))
            rig.finish()
            await rig.until("in colour") { rig.tinted() > 150 }
            rig.close()
        }

        func test_INV3_aRoomOpenedFinished_wearsItsColours() async {
            let rig = LiveFinishRig(hasEnding: false, hasAnalysis: true, isSaidToBeOver: true, hasPage: false)
            rig.welcome(isFinished: true)
            await rig.analysis.open()
            await rig.until("in colour") { rig.tinted() > 150 }
            XCTAssertEqual(given(rig), Given())
            rig.close()
        }

        func test_INV3_confettiFallsOnce_andWithLessMotionNotAtAll() async {
            for isStill in [false, true] {
                let rig = await opened(LiveFinishRig(hasEnding: false, isStill: isStill))
                XCTAssertEqual(rig.flecks(), 0)
                rig.finish()
                await rig.until("it is heard") { rig.plays == 1 }
                let from = Date()
                var most = 0
                while Date().timeIntervalSince(from) < ConfettiEnvelope.duration {
                    most = max(most, rig.flecks())
                    await rig.frame()
                }
                if isStill { XCTAssertEqual(most, 0) } else { XCTAssertGreaterThan(most, 60) }
                for _ in 0..<10 { await rig.frame() }
                XCTAssertEqual(rig.flecks(), 0, "it is over")
                rig.close()
            }
        }
    }
#endif
