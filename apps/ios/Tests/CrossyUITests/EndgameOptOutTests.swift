import Foundation
import XCTest

@testable import CrossyUI

// The endgame is what every completed room shows on iOS (ROADMAP 18.5.6, 18.7 for iOS). One
// per-device escape hatch stays: a link carrying `endgame=0` stores an opt-out, and the device's
// completed rooms show the finished board with the clue list and nothing else. `endgame=1`
// clears it, back to the default. The Analysis panel is gone either way, and an abandoned room
// gets no endgame (ENDGAME.md ruling 17). The server knows nothing of the hatch.

final class EndgameOptOutTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "EndgameOptOutTests"

    override func setUp() {
        super.setUp()
        defaults = UserDefaults(suiteName: suite)
        defaults.removePersistentDomain(forName: suite)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
        super.tearDown()
    }

    // MARK: - The default

    func test_onByDefault_aFreshDeviceShowsTheEndgame() {
        XCTAssertFalse(EndgameOptOut.isOptedOut(defaults))
    }

    // A device that opted in under 18.5 keeps the endgame, and its stale flag changes nothing.
    func test_theOldOptInFlagChangesNothing() {
        defaults.set(true, forKey: "endgame.optIn")
        XCTAssertFalse(EndgameOptOut.isOptedOut(defaults))
        defaults.set(false, forKey: "endgame.optIn")
        XCTAssertFalse(EndgameOptOut.isOptedOut(defaults))
    }

    // MARK: - The hatch

    func test_endgame0StoresTheOptOut_andEndgame1ClearsIt() throws {
        let off = try XCTUnwrap(URL(string: "crossy://endgame?endgame=0"))
        let on = try XCTUnwrap(URL(string: "crossy://endgame?endgame=1"))
        XCTAssertEqual(EndgameOptOut.request(for: off), .optOut)
        XCTAssertEqual(EndgameOptOut.request(for: on), .restore)

        EndgameOptOut.apply(off, to: defaults)
        XCTAssertTrue(EndgameOptOut.isOptedOut(defaults))
        EndgameOptOut.apply(on, to: defaults)
        XCTAssertFalse(EndgameOptOut.isOptedOut(defaults))
    }

    // On a device that never opted out, `endgame=1` is a no-op: the default already holds.
    func test_endgame1OnADefaultDevice_changesNothing() throws {
        EndgameOptOut.apply(try XCTUnwrap(URL(string: "crossy://endgame?endgame=1")), to: defaults)
        XCTAssertFalse(EndgameOptOut.isOptedOut(defaults))
    }

    func test_anyAppLinkMayCarryIt_aUniversalLinkIncluded() throws {
        let invite = try XCTUnwrap(URL(string: "https://crossy.party/g/ABCD2345?endgame=0"))
        XCTAssertEqual(EndgameOptOut.request(for: invite), .optOut)
        EndgameOptOut.apply(invite, to: defaults)
        XCTAssertTrue(EndgameOptOut.isOptedOut(defaults))
        // The invite still means the invite.
        XCTAssertEqual(DeepLinkRouter.route(invite), .invite(code: "ABCD2345"))
    }

    func test_aLinkWithoutTheParameterOrWithAnotherValueChangesNothing() throws {
        EndgameOptOut.apply(try XCTUnwrap(URL(string: "crossy://endgame?endgame=0")), to: defaults)
        for raw in [
            "crossy://game/ABCD2345", "crossy://endgame?endgame=yes", "crossy://endgame?endgame=",
            "https://crossy.party/g/ABCD2345?other=1",
        ] {
            let url = try XCTUnwrap(URL(string: raw))
            XCTAssertNil(EndgameOptOut.request(for: url), raw)
            EndgameOptOut.apply(url, to: defaults)
            XCTAssertTrue(EndgameOptOut.isOptedOut(defaults), raw)
        }
    }

    func test_theHatchLinkItselfRoutesNowhere() throws {
        XCTAssertEqual(
            DeepLinkRouter.route(try XCTUnwrap(URL(string: "crossy://endgame?endgame=0"))), .ignore)
    }

    // MARK: - What a room shows

    func test_aCompletedRoomShowsTheEndgame() {
        XCTAssertEqual(PostGameSurface.choose(status: .completed, endgameOn: true), .endgame)
        XCTAssertTrue(PostGameSurface.endgame.showsEndgame)
        XCTAssertFalse(PostGameSurface.endgame.keepsTheSlot)
    }

    // The hatch, or a composition with no endgame wired (labs, previews): the finished board with
    // the clue slot and its list, the board's own chrome. There is no Analysis panel to fall back on.
    func test_optedOut_aCompletedRoomShowsTheFinishedBoard() {
        XCTAssertEqual(PostGameSurface.choose(status: .completed, endgameOn: false), .board)
        XCTAssertFalse(PostGameSurface.board.showsEndgame)
        XCTAssertTrue(PostGameSurface.board.keepsTheSlot)
    }

    // ENDGAME.md ruling 17: abandoned games get no endgame, opted out or not. Mid-solve is
    // untouched too.
    func test_abandonedAndOngoingRooms_neverShowTheEndgame() {
        for on in [false, true] {
            XCTAssertEqual(PostGameSurface.choose(status: .ongoing, endgameOn: on), .solving)
            XCTAssertEqual(PostGameSurface.choose(status: .abandoned, endgameOn: on), .solving)
        }
        XCTAssertTrue(PostGameSurface.solving.keepsTheSlot)
    }
}
