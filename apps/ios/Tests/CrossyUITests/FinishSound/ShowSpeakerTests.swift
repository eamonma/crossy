import AVFAudio
import CrossyFinishSound
import CrossyProtocol
import CrossyStage
import XCTest

@testable import CrossyUI

/// What really comes out of the speaker when a show plays: the whole way from a show to samples, with an engine that
/// plays to memory.
final class ShowSpeakerTests: XCTestCase {
    private final class Output: @unchecked Sendable {
        // @unchecked: each is set once on the speaker's queue before a test is told that it began.
        var engine: AVAudioEngine?
        var made = 0
    }
    private let output = Output()
    private lazy var speaker = FinishSpeaker { [output] engine in
        let format = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 2)!
        try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
        output.engine = engine
        output.made += 1
    }

    /// The next so many seconds of the left ear, or none once the engine has been let go.
    private func heard(_ seconds: Double) throws -> [Float] {
        let engine = try XCTUnwrap(output.engine)
        guard engine.isRunning else { return [] }
        let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096)!
        var all: [Float] = []
        while all.count < Int(seconds * 44_100) {
            let count = min(4096, Int(seconds * 44_100) - all.count)
            guard try engine.renderOffline(AVAudioFrameCount(count), to: buffer) == .success else { break }
            all += UnsafeBufferPointer(start: buffer.floatChannelData![0], count: Int(buffer.frameLength))
        }
        return all
    }
    private func first(_ sound: [Float]) -> Double? {
        sound.firstIndex { abs($0) > 0.005 }.map { Double($0) / 44_100 }
    }
    private func loudest(_ sound: [Float]) -> Float { sound.map(abs).max() ?? 0 }

    /// A bell a second in, and it comes home after three.
    private func show(bell: Double = 1) -> StageShow {
        var event = StageEvent(at: bell, takes: 0)
        event.sound = .bell
        return StageShow(props: [], events: [event], home: 2.9, still: 1)
    }
    private func play(_ show: StageShow, late: Double = 0) async {
        let began = expectation(description: "it is on its way to be heard")
        speaker.make(show)
        // Made before it begins, as in a room.
        await fulfillment(of: [settled()], timeout: 20)
        speaker.play(show, from: Date().timeIntervalSinceReferenceDate - late) { began.fulfill() }
        await fulfillment(of: [began], timeout: 20)
    }
    /// All that the speaker was asked for so far is done.
    private func settled() -> XCTestExpectation {
        let done = expectation(description: "done")
        speaker.after { done.fulfill() }
        return done
    }

    func test_itsFirstSoundIsHeardWhenItIsSeen_andTheChordAfterIt() async throws {
        await play(show())
        let sound = try heard(4)
        XCTAssertEqual(try XCTUnwrap(first(sound)), 1, accuracy: 0.06)
        XCTAssertGreaterThan(loudest(Array(sound[Int(3.05 * 44_100)...])), 0.05, "the chord")
    }

    func test_oneThatBeginsAtOnceIsNotLost() async throws {
        await play(show(bell: 0), late: 0.05)
        let sound = try heard(0.5)
        XCTAssertLessThan(try XCTUnwrap(first(sound)), 0.02)
        XCTAssertGreaterThan(loudest(sound), 0.05)
    }

    func test_oneThatIsLateGoesOnFromWhereTheShowIs() async throws {
        await play(show(), late: 0.6)
        XCTAssertEqual(try XCTUnwrap(first(try heard(1))), 0.4, accuracy: 0.06)
    }

    func test_skippedItIsGoneInABreath_andTheFinishIsStillHeardOnTheSameEngine() async throws {
        speaker.wake()
        await play(show())
        XCTAssertGreaterThan(loudest(try heard(1.5)), 0.05)
        speaker.end(rings: false)
        // It fades by the clock on the wall, and then nothing is left of it.
        for _ in 0..<500 where loudest(try heard(0.02)) > 0 { try await Task.sleep(for: .milliseconds(10)) }
        XCTAssertEqual(loudest(try heard(0.5)), 0)
        speaker.play(FinishGrid(cols: 5, rows: 5, blocks: []), loud: 1, within: 5)
        await fulfillment(of: [settled()], timeout: 20)
        XCTAssertGreaterThan(loudest(try heard(2)), 0.05)
        XCTAssertEqual(output.made, 1)
    }

    func test_oneThatCameHomeRingsOut_andThenTheEngineIsLetGo() async throws {
        await play(show())
        // Its chord has begun.
        _ = try heard(show().length / 1000 + 0.1)
        speaker.end(rings: true)
        // Longer than a fade takes, and heard all the while.
        for _ in 0..<15 {
            XCTAssertGreaterThan(loudest(try heard(0.02)), 0.02)
            try await Task.sleep(for: .milliseconds(20))
        }
        // It is let go as soon as all of it was written, and then there is nothing to ask.
        _ = try? heard(8)
        for _ in 0..<500 where output.engine?.isRunning == true { try await Task.sleep(for: .milliseconds(20)) }
        XCTAssertEqual(output.engine?.isRunning, false)
    }
}
