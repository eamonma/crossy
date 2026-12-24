//
//  RoomCallUITests.swift
//  CrossyAppUITests
//
//  Calling the room (design/solve/FLARE.md) through the whole screen: a friend's call shows in
//  a room that was still opening when its screen appeared, as every live room is.
//

import XCTest

@MainActor
final class RoomCallUITests: XCTestCase {
    private func room(_ arguments: [String]) -> RoomRig {
        continueAfterFailure = false
        return RoomRig(RoomRig.demoRoom + arguments)
    }

    private func isHere(_ rig: RoomRig) -> XCUIElement {
        rig.app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS ' is here, on '")).firstMatch
    }

    func test_aFriendsCallShows_inARoomThatWasOpening() {
        let rig = room([
            "-demoOpening", "2000", "-demoFlare", "busy", "-demoFlareLead", "4000",
            "-demoFlareKeep",
        ])
        rig.app.launch()
        rig.waitForDeck(timeout: 90)
        XCTAssertTrue(
            isHere(rig).waitForExistence(timeout: 30), "the call never showed after the room opened")
    }
}
