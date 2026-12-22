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

    // The endgame's shape (18.2): a count that only selects the form and is not printed, with a
    // later arg that is. The plural consumes position 1 and the branch reads position 2.
    func test_aPluralThatDoesNotPrintItsCountKeepsTheOtherArg_copyCatalog() {
        XCTAssertEqual(
            Copy.endgame.pick.writtenOver.rightAgain(count: 1, span: "0:08"),
            "The square was right again within 0:08.")
        XCTAssertEqual(
            Copy.endgame.pick.writtenOver.rightAgain(count: 3, span: "0:08"),
            "The squares were right again within 0:08.")
        XCTAssertEqual(
            Copy.endgame.pick.wrongLetter.passedReplacedPlain(count: 1),
            "1 letter was typed in the words through that square before the wrong letter was replaced.")
        XCTAssertEqual(Copy.endgame.pick.wrongLetter.erasedPlain, "The wrong letter was erased.")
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

    // The room's shapes (19.3): a plural that is not the first arg, with string args on both
    // sides of it; a plural branch with no count in it; a select whose branches hold args.
    func test_aPluralAmongOtherArgsKeepsEveryPosition_copyCatalog() {
        XCTAssertEqual(
            Copy.solve.speech.wordAtSquare(
                label: "6 Across", letters: 8, clue: "Porch light.",
                pattern: "P, 5 blank, T, blank", square: 2),
            "6 Across, 8 letters. Porch light. P, 5 blank, T, blank. Square 2.")
        XCTAssertEqual(
            Copy.solve.speech.word(label: "1 Across", letters: 1, clue: "Stop.", pattern: "Empty"),
            "1 Across, 1 letter. Stop. Empty.")
    }

    func test_aPluralBranchWithoutTheCount_copyCatalog() {
        XCTAssertEqual(Copy.check.count(count: 1), "Checked once")
        XCTAssertEqual(Copy.check.count(count: 3), "Checked 3 times")
        XCTAssertEqual(Copy.solve.speech.pattern.blanksFirst(count: 1), "Blank")
        XCTAssertEqual(Copy.solve.speech.pattern.blanks(count: 5), "5 blank")
    }

    func test_aSelectWhoseBranchesHoldArgs_copyCatalog() {
        XCTAssertEqual(
            Copy.room.clock.live(connection: "live", time: "12:58"),
            "Shared time, 12:58, connected, show room facts")
        XCTAssertEqual(
            Copy.room.clock.live(connection: "connecting", time: "0:00"),
            "Shared time, 0:00, connecting, show room facts")
        XCTAssertEqual(Copy.solve.clueTag(number: 12, direction: "across"), "12A")
        XCTAssertEqual(Copy.solve.clueName(number: 47, direction: "down"), "47 Down")
    }
}
