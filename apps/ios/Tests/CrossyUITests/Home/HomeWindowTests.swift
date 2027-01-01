import XCTest

@testable import CrossyUI

// Which home a window has: the phone's, or the list with something beside it. Only its width says.

final class HomeWindowTests: XCTestCase {
    private func home(_ width: CGFloat, from before: HomeWindow = .narrow, isCovered: Bool = false) -> HomeWindow {
        before.resized(to: width, isCovered: isCovered)
    }

    func test_everyIPhoneAndHalfAnIPad_hasThePhonesHome() {
        for width: CGFloat in [320, 375, 402, 440, 507, 605, 678] { XCTAssertEqual(home(width), .narrow, "\(width)") }
    }

    func test_anIPadEitherWayUp_andItsLargerWindows_haveTheListBesideSomething() {
        for width: CGFloat in [744, 820, 834, 951, 1032, 1210, 1376] { XCTAssertEqual(home(width), .wide, "\(width)") }
    }

    /// Another home would be another room: the board would be read again and its person would leave and come back.
    func test_underAPageThatHasTheWholeWindow_nothingIsSwapped() {
        XCTAssertEqual(home(605, from: .wide, isCovered: true), .wide)
        XCTAssertEqual(home(1210, from: .narrow, isCovered: true), .narrow)
        XCTAssertEqual(home(605, from: .wide), .narrow)
        XCTAssertEqual(home(1210, from: .narrow), .wide)
    }

    func test_aWindowNotMeasuredYet_changesNothing() {
        XCTAssertEqual(home(0, from: .wide), .wide)
    }
}
