import XCTest

@testable import CrossyUI

// A magic link can fail while the "Continue another way" sheet covers Welcome (the person
// asked for the code in the sheet, then tapped the link in Mail). Welcome's own failed line
// sits under the medium-detent sheet, so the sheet must surface the failure itself: inline on
// the email step, or by stepping aside from its root list so Welcome's line shows.

final class WelcomeLinkFailureTests: XCTestCase {
    func test_aFailureOnTheEmailStepShowsInline_I3b() {
        XCTAssertEqual(AnotherWayFailure.reaction(to: .failed, sheetAtRoot: false), .inline)
    }

    func test_aFailureAtTheSheetRootDismissesToWelcome_I3b() {
        XCTAssertEqual(AnotherWayFailure.reaction(to: .failed, sheetAtRoot: true), .dismiss)
    }

    func test_everyOtherStateLeavesTheSheetAlone_I3b() {
        for state in [WelcomeState.ready, .authenticating, .unconfigured] {
            XCTAssertEqual(AnotherWayFailure.reaction(to: state, sheetAtRoot: false), .none)
            XCTAssertEqual(AnotherWayFailure.reaction(to: state, sheetAtRoot: true), .none)
        }
    }
}
