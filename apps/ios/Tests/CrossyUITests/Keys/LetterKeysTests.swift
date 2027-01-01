import XCTest

@testable import CrossyUI

// Whether the letter keys are on the screen (design/solve/UX.md, "The keys on a wide window"): one test for each row
// of its table, and then the rows meeting each other.

final class LetterKeysTests: XCTestCase {
    private func keys(attached: Bool = false, _ events: LetterKeys.Event...) -> LetterKeys {
        events.reduce(LetterKeys(isKeyboardAttached: attached)) { $0.after($1) }
    }

    // MARK: - The table

    func test_aRoomOpenedWithAKeyboardAttachedHasNoKeys() {
        XCTAssertFalse(keys(attached: true).areShown)
    }

    func test_aRoomOpenedWithoutOneHasThem() {
        XCTAssertTrue(keys().areShown)
    }

    func test_aKeyboardAttachedPutsThemAway_andAnEarlierPressIsForgotten() {
        XCTAssertFalse(keys(.keyboard(isAttached: true)).areShown)
        let asked = keys(.button, .button)
        XCTAssertTrue(asked.areShown, "asked for")
        XCTAssertFalse(asked.after(.keyboard(isAttached: true)).areShown)
    }

    func test_aKeyboardTakenOffBringsThemBack_andAnEarlierPressIsForgotten() {
        XCTAssertTrue(keys(attached: true, .keyboard(isAttached: false)).areShown)
        let putAway = keys(attached: true, .button, .button)
        XCTAssertFalse(putAway.areShown, "put away by hand")
        XCTAssertTrue(putAway.after(.keyboard(isAttached: false)).areShown)
    }

    func test_theFirstLetterFromAKeyboardTheSystemDidNotReportPutsThemAway() {
        XCTAssertFalse(keys(.hardwareLetter).areShown)
    }

    func test_thePenStartingToWritePutsThemAway() {
        XCTAssertFalse(keys(.penWrites).areShown)
    }

    func test_aFingerOnTheBoardAfterThePenBringsThemBack_unlessAKeyboardIsAttached() {
        XCTAssertTrue(keys(.penWrites, .fingerOnBoard).areShown)
        XCTAssertFalse(keys(attached: true, .penWrites, .fingerOnBoard).areShown)
    }

    func test_theButtonIsTheOtherWay_untilAKeyboardComesOrGoes() {
        let away = keys(.button)
        XCTAssertFalse(away.areShown)
        for event in [LetterKeys.Event.fingerOnBoard, .penWrites, .voiceOver(isOn: true)] {
            XCTAssertFalse(away.after(event).areShown, "\(event)")
        }
        let shown = keys(attached: true, .button)
        XCTAssertTrue(shown.areShown)
        for event in [LetterKeys.Event.hardwareLetter, .penWrites, .fingerOnBoard] {
            XCTAssertTrue(shown.after(event).areShown, "\(event)")
        }
        XCTAssertFalse(shown.after(.button).areShown, "and back")
    }

    func test_voiceOverHasThemWhateverThePenDid_unlessAKeyboardIsAttached() {
        XCTAssertTrue(keys(.penWrites, .voiceOver(isOn: true)).areShown)
        XCTAssertTrue(keys(.voiceOver(isOn: true), .penWrites).areShown)
        XCTAssertFalse(keys(.voiceOver(isOn: true), .penWrites, .voiceOver(isOn: false)).areShown, "the pen still has it")
        XCTAssertFalse(keys(attached: true, .voiceOver(isOn: true)).areShown)
    }

    // MARK: - Where the rows meet

    /// The report is read again whenever the room appears: what has not changed is no news, so a press holds.
    func test_theSameReportAgainChangesNothing() {
        let shown = keys(attached: true, .button)
        XCTAssertEqual(shown.after(.keyboard(isAttached: true)), shown)
        let away = keys(.button)
        XCTAssertEqual(away.after(.keyboard(isAttached: false)), away)
    }

    /// A keyboard that is typed on is attached, whatever the system says of it.
    func test_aKeyboardKnownByItsTypingStays_whileTheSystemReportsNone() {
        let typed = keys(.hardwareLetter)
        XCTAssertEqual(typed.after(.keyboard(isAttached: false)), typed)
        XCTAssertFalse(typed.after(.fingerOnBoard).areShown, "a finger does not take it off")
        let asked = typed.after(.button)
        XCTAssertTrue(asked.areShown)
        XCTAssertTrue(asked.after(.hardwareLetter).areShown, "only the first letter is news")
        XCTAssertTrue(asked.after(.keyboard(isAttached: true)).areShown, "nor is a late report of it")
        XCTAssertTrue(typed.after(.keyboard(isAttached: true)).after(.keyboard(isAttached: false)).areShown)
    }

    func test_aFirstLetterIsAKeyboardComing_soAnEarlierPressIsForgotten() {
        XCTAssertFalse(keys(.button, .button, .hardwareLetter).areShown)
    }

    /// Somebody who was writing when the keyboard came off has the keys: nothing else is there to type on.
    func test_aKeyboardTakenOffWhileThePenWritesBringsThemBack() {
        XCTAssertTrue(keys(attached: true, .penWrites, .keyboard(isAttached: false)).areShown)
    }
}
