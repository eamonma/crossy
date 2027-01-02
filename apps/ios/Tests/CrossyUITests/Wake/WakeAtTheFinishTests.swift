// Crosstopher at a finish seen live, in a whole room that has a finished page: from the last letter on the board turns to
// bisque, and his square stays his own until he is done. WAKE_STILLS=<dir> keeps a picture of each moment, for review.

#if canImport(AppKit)
    import AppKit
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class WakeAtTheFinishTests: XCTestCase {
        private typealias Square = LiveFinishRig.Square

        /// A room that has just been solved, with all that its finish waits for. Its clock is his.
        private func solved(_ rig: LiveFinishRig) async throws -> (his: Int, other: Int, at: Date) {
            await rig.reads.open()
            for _ in 0..<10 { await rig.frame() }
            let his = try XCTUnwrap(rig.beside)
            let other = try XCTUnwrap(rig.fixture.puzzle.blocks.subtracting([his]).min())
            rig.finish()
            await rig.until("the finish has begun") { rig.plays + rig.thuds > 0 }
            return (his, other, Date())
        }

        /// His square on every frame until something is so: black, whatever the squares round it are. He blinks, so his eyes
        /// are open on most of them and not on all.
        private func looks(_ rig: LiveFinishRig, _ his: Int, _ what: String, until isSo: () -> Bool) async {
            await rig.until("he looks: \(what)") { rig.square(his).hasEyes || isSo() }
            var seen: [Square] = []
            while !isSo() {
                seen.append(rig.square(his))
                await rig.frame()
            }
            XCTAssertGreaterThan(seen.count, 5, what)
            XCTAssertGreaterThan(seen.map(\.dark).min() ?? 0, 0.55, "\(what): his square is covered")
            XCTAssertGreaterThan(seen.filter(\.hasEyes).count, seen.count / 2, "\(what): his eyes")
        }

        private func since(_ at: Date) -> Double { Date().timeIntervalSince(at) }
        /// His eyes close at the end of his look, and a frame may take a while to be drawn.
        private let closes = FinishWakeBeats.beats(.finish).close - 0.2

        func test_overTheBisqueHeLooks_untilTheTitlesTakeTheBoard() async throws {
            let rig = LiveFinishRig(hasEnding: true)
            await rig.answer.open()
            let (his, _, _) = try await solved(rig)
            await looks(rig, his, "before the titles") { rig.hasCeremony }
            rig.close()
        }

        /// The bisque fires and the finished board comes up under him, and then he is one of its black squares.
        func test_withNoTitlesHeLooksForHisWholeTime_andThenIsABlackSquareOfTheFinishedBoard() async throws {
            let rig = LiveFinishRig(hasEnding: false, hasTitles: false)
            let (his, other, at) = try await solved(rig)
            await looks(rig, his, "no titles") { self.since(at) > self.closes }
            try await settles(rig, his, other, at)
            rig.close()
        }

        /// The TV has the titles, and this board keeps its bisque until they are over.
        func test_withATVInTheRoomHeLooksForHisWholeTime_andThenIsGlazedAsTheOtherBlackSquaresAre() async throws {
            let rig = LiveFinishRig(hasEnding: false, screens: 1)
            let (his, other, at) = try await solved(rig)
            await looks(rig, his, "a TV") { self.since(at) > self.closes }
            XCTAssertTrue(rig.hasCeremony)
            try await settles(rig, his, other, at)
            rig.close()
        }

        /// He settles into his cell, whose empty frame shows through him as he goes, and the bisque never does.
        private func settles(_ rig: LiveFinishRig, _ his: Int, _ other: Int, _ at: Date) async throws {
            await rig.until("his eyes are closed") { rig.square(his).light < 0.02 }
            var lightest = 0.0
            while since(at) < FinishWakeBeats.duration + 0.5 {
                lightest = max(lightest, rig.square(his).mean)
                await rig.frame()
            }
            let (mine, theirs) = (rig.square(his), rig.square(other))
            XCTAssertEqual(mine.mean, theirs.mean, accuracy: 0.02)
            XCTAssertLessThan(lightest, 0.4, "bisque is 0.8")
        }

        /// He sleeps, so his square is in the board's own wave.
        func test_withLessMotionHeSleeps_andHisSquareIsAsTheOthersAre() async throws {
            let rig = LiveFinishRig(hasEnding: false, isStill: true, hasTitles: false)
            let (his, other, at) = try await solved(rig)
            while since(at) < 2 {
                let (mine, theirs) = (rig.square(his), rig.square(other))
                XCTAssertFalse(mine.hasEyes)
                XCTAssertEqual(mine.mean, theirs.mean, accuracy: 0.04)
                await rig.frame()
            }
            rig.close()
        }

        // MARK: Stills

        func test_pictures() async throws {
            guard let dir = ProcessInfo.processInfo.environment["WAKE_STILLS"] else { throw XCTSkip("WAKE_STILLS") }
            try FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
            for isNight in [false, true] {
                for (name, hasTitles, screens) in [("titles", true, 0), ("plain", false, 0), ("tv", true, 1)] {
                    let rig = LiveFinishRig(hasEnding: false, screens: screens, hasTitles: hasTitles, isNight: isNight)
                    let (_, _, at) = try await solved(rig)
                    for moment in [0.12, 0.6, 1.2, 2.6, 3.5, 3.8, 5, 7.1, 7.75, 8.6] {
                        await rig.until("\(moment)") { self.since(at) >= moment }
                        let file = "\(dir)/\(name)-\(isNight ? "night" : "day")-\(moment).png"
                        try rig.still(scale: 2).representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: file))
                    }
                    rig.close()
                }
            }
        }

        func test_aRoomOpenedFinishedHasHimAsleep_INV3() async throws {
            let rig = LiveFinishRig(hasEnding: false, isSaidToBeOver: true, hasTitles: false)
            rig.welcome(isFinished: true)
            await rig.reads.open()
            await rig.until("its page") { rig.readsGiven == 1 }
            let his = try XCTUnwrap(rig.beside)
            let from = Date()
            while since(from) < 1.5 {
                XCTAssertFalse(rig.square(his).hasEyes)
                await rig.frame()
            }
            rig.close()
        }
    }
#endif
