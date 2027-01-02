// What is said and where it stands (apps/ios/DESIGN.md section 4, "In place").

import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

@MainActor
final class PlacesTests: XCTestCase {
    private var spoken: [String] = []
    private let hands = HandClock()
    private lazy var places = Places(
        sleep: hands.sleep, announce: { [unowned self] in spoken.append($0) })

    func testThreePressesAreThreeMessagesEachWithItsOwnUndo() {
        var undone: [String] = []
        for room in ["a", "b", "c"] {
            places.post("Dismissed \(room)", at: .note(room), leavesRoom: true, undo: { undone.append(room) })
        }
        XCTAssertEqual(places.said.count, 3)
        places.press(.note("b"))
        XCTAssertEqual(undone, ["b"])
        XCTAssertEqual(Set(places.said.keys), [.note("a"), .note("c")])
        XCTAssertFalse(places.isKept(.note("b")), "what Undo brings back stands there again, so nothing keeps its room")
        XCTAssertEqual(spoken.count, 3)
    }

    func testAMessageEndsAtItsOwnTimeAndThenWhatItCouldUndoIsDone() async {
        var gone: [String] = []
        places.post("One", at: .note("a"), leavesRoom: true, undo: {}, gone: { gone.append("a") })
        places.post("Two", at: .crew("b"), isFailure: true, gone: { gone.append("b") })
        await hands.pass(.seconds(5))
        XCTAssertEqual(gone, ["b"])
        XCTAssertNotNil(places.said[.note("a")])
        await hands.pass(.seconds(3))
        XCTAssertEqual(gone, ["b", "a"])
        XCTAssertTrue(places.said.isEmpty)
    }

    /// Nothing on the page moves for a message, or for its going.
    func testTheRoomOfAThingThatIsGoneIsKeptUntilThePageMoves() async {
        places.post("Dismissed", at: .note("a"), leavesRoom: true, undo: {})
        places.post("Not joined", at: .invitation("i"), isFailure: true)
        XCTAssertTrue(places.isKept(.note("a")))
        await hands.pass(.seconds(8))
        XCTAssertTrue(places.isKept(.note("a")))
        XCTAssertFalse(places.isKept(.invitation("i")), "the invitation itself is there again")
        places.pageMoved()
        XCTAssertFalse(places.isKept(.note("a")))
    }

    func testMovingThePageTakesNoMessageAway() {
        places.post("Dismissed", at: .note("a"), leavesRoom: true, undo: {})
        places.pageMoved()
        XCTAssertNotNil(places.said[.note("a")])
        XCTAssertTrue(places.isKept(.note("a")))
    }

    func testANewerMessageInAPlaceEndsTheOneBefore() {
        var told: [String] = []
        places.post("One", at: .heading, undo: { told.append("undo") }, gone: { [places] in
            told.append("gone")
            // Whoever is told sees what stands now.
            XCTAssertEqual(places.said[.heading]?.text, "Two")
        })
        places.post("Two", at: .heading)
        XCTAssertEqual(told, ["gone"])
        places.press(.heading)
        XCTAssertEqual(told, ["gone"], "the newer one has nothing to undo")
    }

    func testAFingerOrTheFocusStopsTheTimeAndItStartsAgain() async {
        places.post("One", at: .note("a"), undo: {})
        await hands.pass(.seconds(1))
        places.hold(.note("a"), true, by: .finger)
        places.hold(.note("a"), true, by: .focus)
        places.hold(.note("a"), false, by: .finger)
        await hands.pass(.seconds(8))
        XCTAssertNotNil(places.said[.note("a")], "the focus is still on the message")
        places.hold(.note("a"), false, by: .focus)
        await hands.pass(.seconds(8))
        XCTAssertNil(places.said[.note("a")])
    }

    /// Leaving a crew keeps its own time, and says so.
    func testAMessageWithATimeOfItsOwnersStandsUntilItsOwnerEndsIt() async {
        var held: [Bool] = []
        places.post("Left", at: .crew("a"), time: .owners { held.append($0) }, leavesRoom: true, undo: {})
        await hands.pass(.seconds(1))
        await hands.pass(.seconds(600))
        XCTAssertNotNil(places.said[.crew("a")])
        places.hold(.crew("a"), true, by: .finger)
        places.hold(.crew("a"), false, by: .finger)
        XCTAssertEqual(held, [true, false])
        places.finish(.crew("a"))
        XCTAssertTrue(places.isKept(.crew("a")))
    }

    // MARK: - The heading

    func testARoomSaysTheNewestOfItsOwnAndOfWhatHasNoPlace() {
        places.post("Copied", at: .room("g"), seconds: 1.6)
        XCTAssertEqual(places.heading(inRoom: "g")?.said.text, "Copied")
        XCTAssertNil(places.heading(inRoom: nil), "a page says nothing of a room's own")
        XCTAssertNil(places.heading(inRoom: "h"), "nor does another room")
        places.post("Added", at: .heading)
        XCTAssertEqual(places.heading(inRoom: "g")?.said.text, "Added")
        XCTAssertEqual(places.heading(inRoom: nil)?.place, .heading)
    }

    func testWhatWasPressedHasGone_soTheHeadingSaysIt() async {
        var gone = 0
        places.post("Never made", at: .making("w"), isFailure: true, gone: { gone += 1 })
        places.moveToHeading(.making("w"))
        XCTAssertNil(places.said[.making("w")])
        XCTAssertEqual(places.said[.heading]?.text, "Never made")
        XCTAssertEqual(spoken.count, 1, "it was heard already")
        await hands.pass(.seconds(5))
        XCTAssertNil(places.said[.heading])
        XCTAssertEqual(gone, 1)
    }

    func testAnotherPressEndsAFailure_andNoOtherMessage() {
        places.post("Failed", at: .heading, isFailure: true)
        places.again(.heading)
        XCTAssertNil(places.said[.heading])
        places.post("Added", at: .heading, undo: {})
        places.again(.heading)
        XCTAssertNotNil(places.said[.heading])
    }

    /// A file opened in a room: the person is not taken from it, and is shown the way.
    func testAMessageThatLeadsSomewhereIsSaidWhereverThePersonIs_andItsButtonLeadsThere() {
        let places = Places(announce: { _ in })
        var led = 0
        places.lead("1 puzzle added", way: "Puzzles") { led += 1 }
        XCTAssertEqual(places.heading(inRoom: "g")?.said.way, "Puzzles")
        XCTAssertEqual(places.heading(inRoom: nil)?.said.hasButton, true)
        places.press(.heading)
        XCTAssertEqual(led, 1)
        XCTAssertNil(places.heading(inRoom: nil))
    }

    /// The bar has one message at a time, the newer, and neither takes the other's button.
    func testAFileAddedAfterACallWasDismissed_leavesTheUndoAsItWas() {
        let places = Places(announce: { _ in })
        var did: [String] = []
        places.post("Dismissed", at: .room("g"), standsAside: true, undo: { did.append("undo") })
        places.lead("1 puzzle added", way: "Puzzles") { did.append("puzzles") }
        XCTAssertEqual(places.heading(inRoom: "g")?.place, .heading)
        places.press(.heading)
        XCTAssertEqual(places.heading(inRoom: "g")?.said.standsAside, true)
        places.press(.room("g"))
        XCTAssertEqual(did, ["puzzles", "undo"])
    }

    /// Whoever cannot see Undo has no time to press it, and it is there again after.
    func testACrewAboutToBeInvited_waitsUnderANewerMessage_andIsThereAfter() async {
        var held: [Bool] = []
        places.post("Inviting", at: .inviting("g"), time: .owners { held.append($0) }, undo: {})
        XCTAssertEqual(held, [])
        places.post("Copied", at: .room("g"))
        XCTAssertEqual(places.heading(inRoom: "g")?.said.text, "Copied")
        places.post("Copied again", at: .room("g"))
        XCTAssertEqual(held, [true])
        await hands.pass(.seconds(3))
        XCTAssertEqual(held, [true, false])
        XCTAssertEqual(places.heading(inRoom: "g")?.said.text, "Inviting")
        XCTAssertEqual(spoken.filter { $0 == "Inviting" }.count, 1)
        places.post("Copied", at: .room("h"))
        XCTAssertEqual(held.count, 2, "another room's message is over nothing here")
    }

    func testTooLateForUndo_andWithdrawnWithoutAWord() {
        var told: [String] = []
        places.post("Inviting", at: .inviting("g"), undo: { told.append("undo") }, gone: { told.append("gone") })
        places.isTooLate(.inviting("g"))
        places.press(.inviting("g"))
        XCTAssertNotNil(places.said[.inviting("g")])
        places.withdraw(.inviting("g"))
        XCTAssertNil(places.said[.inviting("g")])
        XCTAssertEqual(told, [])
    }

    func testSigningOutLeavesNothingAndWhatWasDoneIsDone() {
        var gone = 0
        places.post("One", at: .note("a"), leavesRoom: true, undo: {}, gone: { gone += 1 })
        places.post("Two", at: .heading, gone: { gone += 1 })
        places.forget()
        XCTAssertEqual(gone, 2)
        XCTAssertTrue(places.said.isEmpty)
        XCTAssertFalse(places.isKept(.note("a")))
    }

    // MARK: - The order of a page

    func testAThingThatHasGoneKeepsWhereItStood() {
        let was = ["a", "b", "c", "d"]
        XCTAssertEqual(Places.keeping(of: was, in: ["a", "c", "d"]) { $0 == "b" }, was)
        XCTAssertEqual(Places.keeping(of: was, in: ["c", "d"]) { $0 != "x" }, was)
        XCTAssertEqual(Places.keeping(of: was, in: ["a", "c", "d"]) { _ in false }, ["a", "c", "d"])
        XCTAssertEqual(
            Places.keeping(of: was, in: ["n", "d", "a", "c"]) { $0 == "b" }, ["n", "d", "a", "b", "c"],
            "the page's own order counts, and the one that has gone stays after its neighbour")
        XCTAssertEqual(Places.keeping(of: [String](), in: ["a"]) { _ in true }, ["a"])
    }
}
