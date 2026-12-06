import XCTest

@testable import CrossyCopy

// The generated accessors resolve through the native tables (docs/design/copy-catalog.md,
// "iOS"): en.lproj/<Surface>.strings for plain and placeholder strings, <Surface>.stringsdict
// for plurals, one table per surface. Runs on the host under `swift test`, which is the trap a String Catalog fails.

final class CopyCatalogTests: XCTestCase {
    func test_aPlainStringResolves_copyCatalog() {
        XCTAssertEqual(Copy.settings.solving.skipFilled.title, "Skip filled squares")
    }

    func test_aPlaceholderIsFilled_copyCatalog() {
        XCTAssertEqual(Copy.settings.reactions.replaceHeading(emoji: "🔥"), "Replace 🔥")
        XCTAssertEqual(
            Copy.settings.reactions.position(position: 1, emoji: "🔥"), "Reaction 1, 🔥")
        XCTAssertEqual(Copy.settings.root.version(version: "1.0", build: "12"), "Crossy 1.0 (12)")
    }

    func test_aPluralPicksItsCategory_copyCatalog() {
        XCTAssertEqual(
            Copy.common.displayName.error.tooLong(max: 1), "Use 1 character or fewer.")
        XCTAssertEqual(
            Copy.common.displayName.error.tooLong(max: 2), "Use 2 characters or fewer.")
        XCTAssertEqual(
            Copy.common.displayName.error.tooLong(max: 40), "Use 40 characters or fewer.")
    }

    func test_aSelectPicksItsCaseAndFallsBackToOther_copyCatalog() {
        XCTAssertEqual(Copy.settings.account.signedIn(provider: "apple"), "Signed in with Apple")
        XCTAssertEqual(Copy.settings.account.signedIn(provider: "email"), "Signed in with email")
        XCTAssertEqual(Copy.settings.account.signedIn(provider: "unknown"), "Signed in")
        XCTAssertEqual(Copy.settings.root.provider(provider: "email"), "Email")
        XCTAssertEqual(Copy.settings.root.provider(provider: "unknown"), "")
    }

    func test_iOSReadsTheBaseTextNotTheWebOverride_andItsOwnKeys_copyCatalog() {
        XCTAssertEqual(
            Copy.settings.solving.footer, "These settings apply to this device only.")
        XCTAssertEqual(
            Copy.settings.solving.board.outline.heldBySystem,
            "On because Increase Contrast is on in iOS Settings.")
        XCTAssertEqual(Copy.settings.account.delete, "Delete account\u{2026}")
    }

    func test_eachSurfaceReadsItsOwnTable_copyCatalog() {
        XCTAssertEqual(
            Copy.arrival.code.hint(email: "ada@example.com"), "We sent a code to ada@example.com.")
        XCTAssertEqual(Copy.arrival.welcome.continueWith(provider: "apple"), "Continue with Apple")
        XCTAssertEqual(Copy.arrival.code.resendIn(seconds: 45), "Resend code in 45s")
        XCTAssertEqual(Copy.shell.nav.rooms, "Rooms")
        XCTAssertEqual(Copy.common.signOut, "Sign out")
    }
}
