#if canImport(AppKit)
    import AppKit
    import CrossyProtocol
    import CrossyStore
    import XCTest

    @testable import CrossyUI

    // A finished game opens finished, whatever led into it, on a slow line: nothing under the board until its
    // letters are there, and every letter in the colour of whoever placed it from the frame it is first seen on.
    // OPENS_STRIPS=<dir> keeps a picture of each moment, for review.

    @MainActor
    final class OpensFinishedTests: XCTestCase {
        private func cameFinished(_ rig: OpeningRoomRig, _ what: String) throws {
            let last = try XCTUnwrap(rig.seen.last)
            XCTAssertGreaterThan(last.letters, 100, what)
            XCTAssertTrue(last.under, "\(what): the finished page is there")
            // Everyone's names and colours come with the welcome, so before it a letter's would be a guess.
            XCTAssertGreaterThan(try XCTUnwrap(rig.letteredAt), try XCTUnwrap(rig.welcomedAt), what)
            XCTAssertLessThan(rig.lettersWithoutTheirColour(), 6, "\(what): letters in plain ink first")
            // The two fade in as one, and the first frame of it may show the page's words and not yet a letter.
            XCTAssertLessThan(
                rig.seen.filter { $0.under && $0.letters == 0 }.count, 2,
                "\(what): something under a board with no letters")
            XCTAssertFalse(rig.saidBeforeTheWelcome, what)
        }

        func test_INV3_fromEveryWayInAFinishedGameOpensFinished() async throws {
            for way in OpeningRoomRig.Way.allCases {
                let rig = OpeningRoomRig(way, named: way.rawValue)
                await rig.open()
                try cameFinished(rig, way.rawValue)
                XCTAssertLessThan(
                    try XCTUnwrap(rig.askedAt), try XCTUnwrap(rig.welcomedAt), "\(way): asked beside the socket")
            }
        }

        func test_aServerThatDoesNotSay_isTheBoardAloneUntilTheWelcome() async throws {
            let rig = OpeningRoomRig(.link, named: "unsaid")
            await rig.open(says: .nothing)
            try cameFinished(rig, "unsaid")
        }

        func test_somebodyWhoCameAfterTheFinishOpensToTheFinishedBoardInItsColours() async throws {
            let rig = OpeningRoomRig(.link, later: true, named: "later")
            await rig.open()
            try cameFinished(rig, "later")
        }

        func test_aGameBeingSolvedHasItsKeysAndItsClueWithTheFirstAnswer() async throws {
            let rig = OpeningRoomRig(.link, finished: false, named: "playing")
            await rig.open(finished: false)
            XCTAssertTrue(rig.seen.contains { $0.under && $0.letters == 0 }, "\(rig.seen)")
        }

        func test_INV3_aFinishSeenLiveKeepsItsLettersOnEveryFrame() async throws {
            let rig = OpeningRoomRig(.link, finished: false)
            await rig.open(finished: false)
            await rig.finish()
            XCTAssertFalse(rig.seen.contains { $0.letters == 0 }, "\(rig.seen)")
        }
    }
#endif
