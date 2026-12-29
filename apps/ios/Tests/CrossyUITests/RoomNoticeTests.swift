import CrossyCopy
import XCTest

@testable import CrossyUI

// The room's notice (RoomNotice.swift): the one short line the room says after an action
// whose own surface has already closed. Ending the game (the facts sheet), removing someone
// (the roster menu) and making the share card (the share menu) each fail after the person's
// control is gone, and Copy link closes its menu, so the room itself says what happened.
// Asserted against the catalog accessors, never their English.

@MainActor
final class RoomNoticeTests: XCTestCase {
    // ID-5, errors say what went wrong: each failure reads its catalog sentence, and Copy
    // link reads the catalog's Copied.
    func test_eachNoticeReadsItsCatalogLine_ID5() {
        XCTAssertEqual(RoomNotice.endGameFailed.text, Copy.room.endGame.failed)
        XCTAssertEqual(RoomNotice.removeFailed.text, Copy.room.roster.remove.failed)
        XCTAssertEqual(RoomNotice.shareCardFailed.text, Copy.share.card.failed)
        XCTAssertEqual(RoomNotice.linkCopied.text, Copy.room.share.copied)
        XCTAssertEqual(RoomNotice.tvConnected.text, Copy.remote.tv.connected)
    }

    // Join in says why it did not happen: no connection, or the server's no. The sentences are the
    // website's.
    func test_aFailedJoinInReadsTheSentenceOfItsFailure_ID5() {
        XCTAssertEqual(RoomNotice.joinInFailed(.offline).text, Copy.common.errors.network)
        XCTAssertEqual(
            RoomNotice.joinInFailed(ArrivalFailure(code: "INTERNAL")).text, Copy.common.errors.unknown)
    }

    // The caller's own quiet line after calling the room, and the hint a plain tap earns
    // (design/solve/FLARE.md F3, F5): the clue bar is where the phone says both.
    func test_theCallsQuietLinesReadTheirCatalogLines_F3_F5() {
        XCTAssertEqual(
            RoomNotice.flareSent(label: "12 Across").text,
            Copy.room.flare.sent(label: "12 Across"))
        XCTAssertEqual(RoomNotice.flareHoldHint.text, Copy.room.flare.holdHint)
        XCTAssertEqual(RoomNotice.flareSent(label: "1 Down").seconds, FlareCall.sentLineSeconds)
        XCTAssertEqual(RoomNotice.flareHoldHint.seconds, FlareCall.hintSeconds)
    }

    // A failure stands long enough to read a sentence; the copy confirmation is a blink.
    func test_aFailureStandsLongerThanTheCopyConfirmation_ID5() {
        for failure in [RoomNotice.endGameFailed, .removeFailed, .shareCardFailed, .joinInFailed(.offline)] {
            XCTAssertGreaterThanOrEqual(failure.seconds, 3)
            XCTAssertGreaterThan(failure.seconds, RoomNotice.linkCopied.seconds)
        }
        XCTAssertLessThanOrEqual(RoomNotice.linkCopied.seconds, 2)
        // A TV on its way is a sentence too.
        XCTAssertGreaterThanOrEqual(RoomNotice.tvConnected.seconds, 3)
    }

    // The clue bar says all of them but one: Join in is still there to say why it did nothing.
    func test_eachIsSaidInTheRoomsOwnPlace_andJoinInOnItsButton() {
        let model = RoomNoticeModel(places: Places(announce: { _ in }), gameId: "g")
        model.post(.endGameFailed)
        XCTAssertEqual(model.places.said[.room("g")]?.text, Copy.room.endGame.failed)
        XCTAssertEqual(model.places.said[.room("g")]?.isFailure, true)
        model.post(.joinInFailed(.offline))
        XCTAssertEqual(model.places.said[.joinIn("g")]?.text, Copy.common.errors.network)
        XCTAssertNotNil(model.places.said[.room("g")])
    }

    // A line says how long it stands (ID-5), and the person who tried it hears it too.
    func test_aLineStandsForItsOwnTime_andIsAnnounced_ID5() async {
        let hands = HandClock()
        var announced: [String] = []
        let model = RoomNoticeModel(
            places: Places(sleep: hands.sleep, announce: { announced.append($0) }), gameId: "g")
        model.post(.linkCopied)
        XCTAssertEqual(announced, [Copy.room.share.copied])
        await hands.pass(.milliseconds(1_590))
        XCTAssertNotNil(model.said)
        await hands.pass(.milliseconds(20))
        XCTAssertNil(model.said)
    }
}
