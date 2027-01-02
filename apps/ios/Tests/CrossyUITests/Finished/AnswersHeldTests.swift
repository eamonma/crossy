// When a whole room asks for what its finish is drawn with: the log, what was said of it, and who was right first.

#if canImport(AppKit)
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class AnswersHeldTests: XCTestCase {
        func test_eachAnswerIsAskedForOnce_atTheFinish_howeverOftenTheLineComesAndGoes() async {
            let rig = LiveFinishRig(hasEnding: false, hasAnalysis: true)
            for _ in 0..<10 { await rig.frame() }
            XCTAssertEqual(rig.asked.log + rig.asked.picks + rig.asked.analysis, 0, "before the finish (INV-6)")
            rig.finish()
            await rig.until("all three are asked for") {
                rig.asked.log > 0 && rig.asked.picks > 0 && rig.asked.analysis > 0
            }
            rig.store.connectionLost()
            for _ in 0..<5 { await rig.frame() }
            rig.welcome(isFinished: true)
            for _ in 0..<5 { await rig.frame() }
            await rig.reads.open()
            await rig.until("the log and what was said of it") { rig.readsGiven > 0 }
            for _ in 0..<10 { await rig.frame() }
            XCTAssertEqual(rig.asked.log, 1)
            XCTAssertEqual(rig.asked.picks, 1)
            XCTAssertEqual(rig.asked.analysis, 1)
            rig.close()
        }

        /// What led here may be wrong about a room. What it asked for then is not what its finish is drawn with.
        func test_aRoomSaidToBeOverThatIsNot_asksAgainAtItsFinish() async {
            let rig = LiveFinishRig(hasEnding: false, isSaidToBeOver: true)
            await rig.until("asked for before the welcome") { rig.asked.log == 1 && rig.asked.picks == 1 }
            rig.welcome()
            for _ in 0..<5 { await rig.frame() }
            await rig.reads.open()
            await rig.until("the first answers") { rig.readsGiven == 1 }
            for _ in 0..<10 { await rig.frame() }
            XCTAssertEqual(rig.asked.log, 1)
            XCTAssertNil(rig.credits)
            rig.finish()
            await rig.until("asked for again") { rig.asked.log == 2 && rig.asked.picks == 2 }
            await rig.until("the titles") { rig.credits != nil }
            rig.close()
        }
    }
#endif
