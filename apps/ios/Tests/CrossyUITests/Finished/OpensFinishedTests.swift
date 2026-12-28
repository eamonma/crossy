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
        private func cameFinished(_ rig: OpeningRoomRig, _ what: String, beforeTheWelcome: Bool = false) throws {
            let last = try XCTUnwrap(rig.seen.last)
            XCTAssertGreaterThan(last.letters, 100, what)
            XCTAssertTrue(last.under, "\(what): the finished page is there")
            // Until somebody has said everyone's names and colours, a letter's would be a guess.
            XCTAssertEqual(
                try XCTUnwrap(rig.letteredAt) < XCTUnwrap(rig.welcomedAt), beforeTheWelcome,
                "\(what): the letters, against the welcome")
            XCTAssertLessThan(rig.lettersWithoutTheirColour(), 6, "\(what): letters in plain ink first")
            // The two fade in as one, and the first frame of it may show the page's words and not yet a letter.
            XCTAssertLessThan(
                rig.seen.filter { $0.under && $0.letters == 0 }.count, 2,
                "\(what): something under a board with no letters")
            XCTAssertEqual(rig.saidBeforeTheWelcome, beforeTheWelcome, what)
        }

        func test_INV3_fromEveryWayInAFinishedGameOpensFinished() async throws {
            for way in OpeningRoomRig.Way.allCases {
                let rig = OpeningRoomRig(way, named: way.rawValue)
                // A socket slow enough that a slow machine's letters are still well before it.
                await rig.open(welcome: 3)
                try cameFinished(rig, way.rawValue, beforeTheWelcome: true)
                XCTAssertLessThan(
                    try XCTUnwrap(rig.askedAt), try XCTUnwrap(rig.welcomedAt), "\(way): asked beside the socket")
            }
        }

        /// Two seconds and a half after everything else has come to rest: a welcome with nothing new in it.
        func test_INV3_nothingOnAFinishedBoardOrItsPageChangesWhenTheWelcomeComes() async throws {
            for way in [OpeningRoomRig.Way.rooms, .link] {
                let rig = OpeningRoomRig(way)
                await rig.open(welcome: 3.5)
                try cameFinished(rig, way.rawValue, beforeTheWelcome: true)
                XCTAssertFalse(rig.changedWithTheWelcome, way.rawValue)
            }
        }

        func test_aServerThatDoesNotSayWhoIsWho_isWaitedForAsBefore() async throws {
            for way in [OpeningRoomRig.Way.rooms, .link] {
                let rig = OpeningRoomRig(way)
                await rig.open(says: .onlyTheEnd)
                try cameFinished(rig, way.rawValue)
                XCTAssertTrue(rig.changedWithTheWelcome, way.rawValue)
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
