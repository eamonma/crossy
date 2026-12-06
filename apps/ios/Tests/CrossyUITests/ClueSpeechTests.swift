import XCTest

@testable import CrossyUI

// What VoiceOver says on the solve screen (design/solve/ACCESSIBILITY.md, VoiceOver: a way
// to solve; A6, A7). Every spoken string lives in ClueSpeech and is pinned here verbatim,
// so the copy is reviewable in one place and ready to localize. The contract's examples
// are the first two tests.

final class ClueSpeechTests: XCTestCase {
    // MARK: The slot, the contract's examples

    func test_slotValue_contractExample1_patternAndSquare_A6() {
        // 6 Across, 8 letters, P in square 1 and T in square 7, the cursor on square 2.
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 6, isAcross: true,
                clue: "The one who leaves the porch light on and waits up until everyone is home",
                squares: ["P", nil, nil, nil, nil, nil, "T", nil], cursor: 1),
            "6 Across, 8 letters. The one who leaves the porch light on and waits up until everyone is home. P, 5 blank, T, blank. Square 2."
        )
    }

    func test_slotValue_contractExample2_anEmptyWord_A6() {
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 7, isAcross: true, clue: "Giver, no strings",
                squares: [nil, nil, nil, nil, nil], cursor: 0),
            "7 Across, 5 letters. Giver, no strings. Empty. Square 1.")
    }

    func test_slotValue_keepsTheCluesOwnPunctuation_andReadsDown() {
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 12, isAcross: false, clue: "Who's there?",
                squares: ["S", "T", "A", "R", "S"], cursor: 4),
            "12 Down, 5 letters. Who's there? S, T, A, R, S. Square 5.")
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 1, isAcross: true, clue: "Ends with a stop.", squares: [nil], cursor: 0),
            "1 Across, 1 letter. Ends with a stop. Empty. Square 1.")
    }

    func test_slotValue_withoutACursorInTheWord_leavesTheSquareOut() {
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 3, isAcross: true, clue: "Sprint", squares: [nil, "A"], cursor: nil),
            "3 Across, 2 letters. Sprint. Blank, A.")
    }

    func test_slotValue_fromAnEntryAndTheBoard_findsTheCursorInTheWord() {
        let entry = ClueEntry(number: 16, text: "Porch light", cells: [20, 21, 22], isAcross: true)
        let board: [Int: String] = [20: "O", 22: "N"]
        XCTAssertEqual(
            ClueSpeech.slotValue(entry: entry, value: { board[$0] }, cursorCell: 21),
            "16 Across, 3 letters. Porch light. O, blank, N. Square 2.")
        XCTAssertEqual(
            ClueSpeech.slotValue(entry: entry, value: { board[$0] }, cursorCell: 99),
            "16 Across, 3 letters. Porch light. O, blank, N.")
    }

    // MARK: The pattern

    func test_pattern_lettersSpelled_runsOfBlankCounted_rebusWhole() {
        XCTAssertEqual(ClueSpeech.pattern([nil, nil, nil]), "Empty")
        XCTAssertEqual(ClueSpeech.pattern(["A", "B"]), "A, B")
        XCTAssertEqual(ClueSpeech.pattern([nil, "B", nil, nil]), "Blank, B, 2 blank")
        XCTAssertEqual(ClueSpeech.pattern(["HEART", nil]), "HEART, blank")
        XCTAssertEqual(ClueSpeech.pattern([]), "Empty")
    }

    // MARK: The slot's other states, name, actions

    func test_slot_nameHintsAndInputLabels_A7() {
        XCTAssertEqual(ClueSpeech.slotLabel, "Clue")
        XCTAssertEqual(ClueSpeech.slotInputLabels, ["Clue", "Clue list"])
        XCTAssertEqual(ClueSpeech.slotHint(listOpen: false), "Shows all clues.")
        XCTAssertEqual(ClueSpeech.slotHint(listOpen: true), "Hides the clue list.")
        XCTAssertEqual(ClueSpeech.noWord, "No word here.")
        XCTAssertEqual(ClueSpeech.rebusValue(buffer: ""), "Rebus entry, empty.")
        XCTAssertEqual(ClueSpeech.rebusValue(buffer: "HEART"), "Rebus entry, HEART.")
    }

    func test_slot_customActions_A6() {
        XCTAssertEqual(ClueSpeech.switchDirectionAction(isAcross: true), "Switch to Down")
        XCTAssertEqual(ClueSpeech.switchDirectionAction(isAcross: false), "Switch to Across")
        XCTAssertEqual(ClueSpeech.rebusAction, "Rebus")
        XCTAssertEqual(ClueSpeech.clueListAction, "Clue list")
    }

    // MARK: The direction key

    func test_directionKey_hasAStableName_itsAxisIsTheValue_A7() {
        XCTAssertEqual(ClueSpeech.directionKeyLabel, "Direction")
        XCTAssertEqual(ClueSpeech.directionName(isAcross: true), "Across")
        XCTAssertEqual(ClueSpeech.directionName(isAcross: false), "Down")
        XCTAssertEqual(
            ClueSpeech.directionKeyInputLabels, ["Direction", "Across", "Down", "Switch direction"])
        XCTAssertEqual(ClueSpeech.directionKeyHint(isAcross: true), "Switches to Down.")
        XCTAssertEqual(ClueSpeech.directionKeyHint(isAcross: false), "Switches to Across.")
    }

    // MARK: The deck and the verb row

    func test_deckKeys_nameTheirLetterOrTheirAct() {
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.letter("Q"), rebusOpen: false), "Q")
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.backspace, rebusOpen: false), "Delete")
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.rebus, rebusOpen: false), "Rebus")
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.rebus, rebusOpen: true), "Commit rebus")
    }

    func test_verbRow_names() {
        XCTAssertEqual(ClueSpeech.previousClueKey, "Previous clue")
        XCTAssertEqual(ClueSpeech.nextClueKey, "Next clue")
        XCTAssertEqual(ClueSpeech.reactKey, "React")
        XCTAssertEqual(ClueSpeech.reactKeyValue(open: true), "Open")
        XCTAssertEqual(ClueSpeech.reactKeyValue(open: false), "")
        XCTAssertEqual(ClueSpeech.reactWith("🔥"), "React with 🔥")
    }

    // MARK: The clue list

    func test_listRow_readsTheNumberAndDirectionInFull_notTheTag_A6() {
        XCTAssertEqual(
            ClueSpeech.listRow(number: 6, isAcross: true, clue: "The one who leaves"),
            "6 Across, The one who leaves")
        XCTAssertEqual(
            ClueSpeech.listRow(number: 12, isAcross: false, clue: "Giver, no strings"),
            "12 Down, Giver, no strings")
    }

    // MARK: Copy rules

    func test_noSpokenStringCarriesAnEmDash() {
        let strings = [
            ClueSpeech.slotValue(
                number: 6, isAcross: true, clue: "Clue", squares: ["A", nil], cursor: 0),
            ClueSpeech.slotLabel, ClueSpeech.noWord, ClueSpeech.rebusValue(buffer: "AB"),
            ClueSpeech.slotHint(listOpen: true), ClueSpeech.slotHint(listOpen: false),
            ClueSpeech.switchDirectionAction(isAcross: true), ClueSpeech.rebusAction,
            ClueSpeech.clueListAction, ClueSpeech.directionKeyLabel,
            ClueSpeech.directionKeyHint(isAcross: true),
            ClueSpeech.listRow(number: 1, isAcross: true, clue: "Clue"),
        ]
        for string in strings { XCTAssertFalse(string.contains("\u{2014}"), string) }
    }
}
