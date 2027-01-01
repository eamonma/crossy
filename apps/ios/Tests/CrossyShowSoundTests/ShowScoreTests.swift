import CrossyProtocol
import CrossyStage
import Foundation
import XCTest

@testable import CrossyShowSound

/// All that is heard of one show, put together.
final class ShowScoreTests: XCTestCase {
    /// A thousand samples a second, so a sample is a millisecond.
    private let rate = 1000.0
    private func heard(_ at: Double, _ sound: StageSound?, _ note: Int? = nil) -> StageShow.Heard {
        StageShow.Heard(at: at, sound: sound, note: note)
    }

    func test_eachIsAtItsTime_andTheChordIsUnderThem() {
        let click = ShowTone([[1, 0, 0, 0]])
        let score = ShowScore([heard(20, .pop), heard(900, nil)], rate: rate) { _ in click }
        XCTAssertEqual(score.sound.left[20], 0.9, accuracy: 1e-5)
        XCTAssertEqual(score.sound.right[20], 0.9, accuracy: 1e-5)
        XCTAssertEqual(score.sound.left[900], 0.9 * 0.631, accuracy: 1e-3)
        XCTAssertEqual(score.sound.left[19], 0, accuracy: 1e-6)
        // The room answers the one and not the chord.
        XCTAssertGreaterThan(score.sound.left[28..<300].map(abs).max()!, 0.001)
        XCTAssertEqual(score.sound.left.count, 904)
        XCTAssertEqual(score.sound.left[901], 0, accuracy: 1e-5)
        XCTAssertEqual(score.begins, 0.02)
        XCTAssertEqual(score.home, 0.9)
    }

    func test_theRoomIsWhatAdditionSaysItIs() {
        let random = Dsp.Random(7)
        let (sound, room) = (Dsp.noise(1000, 0.3, random), Dsp.noise(1000, 0.07, random))
        let quick = ShowRoom.convolved(sound, room)
        XCTAssertEqual(quick.count, 369)
        for n in quick.indices {
            let slow = room.indices.reduce(Float(0)) { sum, k in
                sound.indices.contains(n - k) ? sum + room[k] * sound[n - k] : sum
            }
            XCTAssertEqual(quick[n], slow, accuracy: 1e-4)
        }
    }

    func test_theChordIsThePieceFromItsLandingToItsEnd_andComesInWithoutAClick() {
        let piece = (0..<5200).map { Float($0 < 1660 ? 0.1 : 0.8) }
        let chord = ShowScore.landing(of: ShowTone([piece, piece]), at: 1660, rate: rate).left
        XCTAssertEqual(chord.count, 5200 - 1660 + 6)
        XCTAssertEqual(chord[0], 0)
        XCTAssertEqual(chord[6], 0.8, accuracy: 1e-6)
    }

    /// How long a show's sounds take to be made, in this build, said in the log.
    func test_aShowsSoundsAreReadyBeforeItsFirst() throws {
        let show = StageShow(
            props: [], events: StageSound.allCases.enumerated().map { i, sound in
                var event = StageEvent(at: Double(i) * 0.8, takes: 0)
                event.sound = sound
                return event
            }, home: 12, still: 6)
        let took = ContinuousClock().measure { _ = ShowScore(show, rate: 44_100, chord: nil) }
        print("SAY all fourteen ready in \(took)")
        XCTAssertLessThan(took, .seconds(8), "on a slow machine, with nothing optimized")
    }
}
