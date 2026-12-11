import Foundation
import XCTest

@testable import CrossyUI

// The endgame ships dark (ROADMAP 18.5): nobody sees it unless their device opted in. A link
// carrying `endgame=1` stores the flag, `endgame=0` clears it, and with the flag off the
// completed room keeps today's post-game exactly. The server knows nothing of the flag.

final class EndgameOptInTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "EndgameOptInTests"

    override func setUp() {
        super.setUp()
        defaults = UserDefaults(suiteName: suite)
        defaults.removePersistentDomain(forName: suite)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
        super.tearDown()
    }

    func test_offUntilALinkTurnsItOn() {
        XCTAssertFalse(EndgameOptIn.isOn(defaults))
    }

    func test_aLinkCarryingEndgame1StoresIt_andEndgame0ClearsIt() throws {
        let on = try XCTUnwrap(URL(string: "crossy://endgame?endgame=1"))
        let off = try XCTUnwrap(URL(string: "crossy://endgame?endgame=0"))
        XCTAssertEqual(EndgameOptIn.change(for: on), true)
        XCTAssertEqual(EndgameOptIn.change(for: off), false)

        EndgameOptIn.apply(on, to: defaults)
        XCTAssertTrue(EndgameOptIn.isOn(defaults))
        EndgameOptIn.apply(off, to: defaults)
        XCTAssertFalse(EndgameOptIn.isOn(defaults))
    }

    func test_anyAppLinkMayCarryIt_aUniversalLinkIncluded() throws {
        let invite = try XCTUnwrap(URL(string: "https://crossy.party/g/ABCD2345?endgame=1"))
        XCTAssertEqual(EndgameOptIn.change(for: invite), true)
        EndgameOptIn.apply(invite, to: defaults)
        XCTAssertTrue(EndgameOptIn.isOn(defaults))
        // The invite still means the invite.
        XCTAssertEqual(DeepLinkRouter.route(invite), .invite(code: "ABCD2345"))
    }

    func test_aLinkWithoutTheParameterOrWithAnotherValueChangesNothing() throws {
        EndgameOptIn.apply(try XCTUnwrap(URL(string: "crossy://endgame?endgame=1")), to: defaults)
        for raw in [
            "crossy://game/ABCD2345", "crossy://endgame?endgame=yes", "crossy://endgame?endgame=",
            "https://crossy.party/g/ABCD2345?other=0",
        ] {
            let url = try XCTUnwrap(URL(string: raw))
            XCTAssertNil(EndgameOptIn.change(for: url), raw)
            EndgameOptIn.apply(url, to: defaults)
            XCTAssertTrue(EndgameOptIn.isOn(defaults), raw)
        }
    }

    func test_theOptInLinkItselfRoutesNowhere() throws {
        XCTAssertEqual(
            DeepLinkRouter.route(try XCTUnwrap(URL(string: "crossy://endgame?endgame=1"))), .ignore)
    }

    // MARK: - Shipping dark

    func test_flagOff_aCompletedRoomKeepsTodaysPostGame_theAnalysisPanel() {
        XCTAssertEqual(PostGameSurface.choose(status: .completed, endgameOn: false), .analysis)
        XCTAssertFalse(PostGameSurface.analysis.showsEndgame)
        XCTAssertTrue(PostGameSurface.analysis.keepsTodaysChrome)
    }

    func test_flagOn_aCompletedRoomShowsTheEndgame_andNothingElseChanges() {
        XCTAssertEqual(PostGameSurface.choose(status: .completed, endgameOn: true), .endgame)
        XCTAssertTrue(PostGameSurface.endgame.showsEndgame)
        XCTAssertFalse(PostGameSurface.endgame.keepsTodaysChrome)
        // Mid-solve and an abandoned room are untouched by the flag (ENDGAME.md section 3:
        // abandoned stays one quiet line).
        for on in [false, true] {
            XCTAssertEqual(PostGameSurface.choose(status: .ongoing, endgameOn: on), .solving)
            XCTAssertEqual(PostGameSurface.choose(status: .abandoned, endgameOn: on), .solving)
        }
    }
}
