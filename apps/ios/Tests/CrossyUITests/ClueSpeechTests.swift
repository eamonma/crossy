import CrossyCopy
import XCTest

@testable import CrossyUI

// What VoiceOver says on the solve screen (design/solve/ACCESSIBILITY.md, VoiceOver: a way
// to solve; A6, A7). The words are in copy/solve.yaml and copy/room.yaml; ClueSpeech
// composes whole messages from them (copy-catalog.md §8: spoken lines are whole messages
// with args). These tests hold the composition, against the accessors, never their English:
// which message, which args, which pattern pieces in which order. The clue's own text is
// puzzle content, so it appears here as data.

final class ClueSpeechTests: XCTestCase {
    private let pattern = Copy.solve.speech.pattern.self

    private func label(_ number: Int, _ isAcross: Bool) -> String {
        Copy.solve.clueName(number: number, direction: isAcross ? "across" : "down")
    }

    // MARK: The slot, the contract's examples

    func test_slotValue_contractExample1_patternAndSquare_A6() {
        // 6 Across, 8 letters, P in square 1 and T in square 7, the cursor on square 2.
        let clue = "The one who leaves the porch light on and waits up until everyone is home"
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 6, isAcross: true, clue: clue,
                squares: ["P", nil, nil, nil, nil, nil, "T", nil], cursor: 1),
            Copy.solve.speech.wordAtSquare(
                label: label(6, true), letters: 8, clue: clue + ".",
                pattern: CopyList.series(["P", pattern.blanks(count: 5), "T", pattern.blanks(count: 1)]),
                square: 2))
    }

    func test_slotValue_contractExample2_anEmptyWord_A6() {
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 7, isAcross: true, clue: "Giver, no strings",
                squares: [nil, nil, nil, nil, nil], cursor: 0),
            Copy.solve.speech.wordAtSquare(
                label: label(7, true), letters: 5, clue: "Giver, no strings.",
                pattern: pattern.empty, square: 1))
    }

    func test_slotValue_keepsTheCluesOwnPunctuation_andReadsDown() {
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 12, isAcross: false, clue: "Who's there?",
                squares: ["S", "T", "A", "R", "S"], cursor: 4),
            Copy.solve.speech.wordAtSquare(
                label: label(12, false), letters: 5, clue: "Who's there?",
                pattern: CopyList.series(["S", "T", "A", "R", "S"]), square: 5))
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 1, isAcross: true, clue: "Ends with a stop.", squares: [nil], cursor: 0),
            Copy.solve.speech.wordAtSquare(
                label: label(1, true), letters: 1, clue: "Ends with a stop.",
                pattern: pattern.empty, square: 1))
        XCTAssertEqual(ClueSpeech.sentence("Wow!"), "Wow!")
        XCTAssertEqual(ClueSpeech.sentence("Sprint"), "Sprint.")
        XCTAssertEqual(ClueSpeech.sentence(""), "")
    }

    func test_slotValue_withoutACursorInTheWord_readsTheWordMessage() {
        XCTAssertEqual(
            ClueSpeech.slotValue(
                number: 3, isAcross: true, clue: "Sprint", squares: [nil, "A"], cursor: nil),
            Copy.solve.speech.word(
                label: label(3, true), letters: 2, clue: "Sprint.",
                pattern: CopyList.series([pattern.blanksFirst(count: 1), "A"])))
    }

    func test_slotValue_fromAnEntryAndTheBoard_findsTheCursorInTheWord() {
        let entry = ClueEntry(number: 16, text: "Porch light", cells: [20, 21, 22], isAcross: true)
        let board: [Int: String] = [20: "O", 22: "N"]
        let spelled = CopyList.series(["O", pattern.blanks(count: 1), "N"])
        XCTAssertEqual(
            ClueSpeech.slotValue(entry: entry, value: { board[$0] }, cursorCell: 21),
            Copy.solve.speech.wordAtSquare(
                label: label(16, true), letters: 3, clue: "Porch light.", pattern: spelled,
                square: 2))
        XCTAssertEqual(
            ClueSpeech.slotValue(entry: entry, value: { board[$0] }, cursorCell: 99),
            Copy.solve.speech.word(
                label: label(16, true), letters: 3, clue: "Porch light.", pattern: spelled))
    }

    // MARK: The pattern

    func test_pattern_lettersSpelled_runsOfBlankCounted_theOpeningRunReadsFirst_rebusWhole() {
        XCTAssertEqual(ClueSpeech.pattern([nil, nil, nil]), pattern.empty)
        XCTAssertEqual(ClueSpeech.pattern([]), pattern.empty)
        XCTAssertEqual(ClueSpeech.pattern(["A", "B"]), CopyList.series(["A", "B"]))
        XCTAssertEqual(
            ClueSpeech.pattern([nil, "B", nil, nil]),
            CopyList.series([pattern.blanksFirst(count: 1), "B", pattern.blanks(count: 2)]))
        XCTAssertEqual(
            ClueSpeech.pattern([nil, nil, "B"]),
            CopyList.series([pattern.blanksFirst(count: 2), "B"]))
        XCTAssertEqual(
            ClueSpeech.pattern(["HEART", nil]),
            CopyList.series(["HEART", pattern.blanks(count: 1)]))
    }

    // MARK: The slot's other states, name, actions

    func test_slot_nameHintsAndInputLabels_A7() {
        XCTAssertEqual(ClueSpeech.slotLabel, Copy.solve.slot.name)
        XCTAssertEqual(ClueSpeech.slotInputLabels, [Copy.solve.slot.name, Copy.solve.clueList.name])
        XCTAssertEqual(ClueSpeech.slotHint(listOpen: false), Copy.solve.clueList.show)
        XCTAssertEqual(ClueSpeech.slotHint(listOpen: true), Copy.solve.clueList.hide)
        XCTAssertEqual(ClueSpeech.noWord, Copy.solve.speech.noWord)
        XCTAssertEqual(ClueSpeech.rebusValue(buffer: ""), Copy.solve.rebus.speech.empty)
        XCTAssertEqual(
            ClueSpeech.rebusValue(buffer: "HEART"), Copy.solve.rebus.speech.value(letters: "HEART"))
    }

    // Each action names the direction it switches TO.
    func test_slot_customActions_A6() {
        XCTAssertEqual(
            ClueSpeech.switchDirectionAction(isAcross: true),
            Copy.solve.switchDirection(direction: "down"))
        XCTAssertEqual(
            ClueSpeech.switchDirectionAction(isAcross: false),
            Copy.solve.switchDirection(direction: "across"))
        XCTAssertNotEqual(
            ClueSpeech.switchDirectionAction(isAcross: true),
            ClueSpeech.switchDirectionAction(isAcross: false))
        XCTAssertEqual(ClueSpeech.rebusAction, Copy.solve.rebus.start)
        XCTAssertEqual(ClueSpeech.clueListAction, Copy.solve.clueList.name)
    }

    // MARK: The direction key

    func test_directionKey_hasAStableName_itsAxisIsTheValue_A7() {
        XCTAssertEqual(ClueSpeech.directionKeyLabel, Copy.solve.directionKey.name)
        XCTAssertEqual(
            ClueSpeech.directionName(isAcross: true), Copy.solve.direction.name(direction: "across"))
        XCTAssertEqual(
            ClueSpeech.directionName(isAcross: false), Copy.solve.direction.name(direction: "down"))
        XCTAssertEqual(
            ClueSpeech.directionKeyInputLabels,
            [
                Copy.solve.directionKey.name, Copy.solve.direction.name(direction: "across"),
                Copy.solve.direction.name(direction: "down"), Copy.solve.directionKey.alias,
            ])
        XCTAssertEqual(
            ClueSpeech.directionKeyHint(isAcross: true),
            Copy.solve.directionKey.hint(direction: "down"))
        XCTAssertEqual(
            ClueSpeech.directionKeyHint(isAcross: false),
            Copy.solve.directionKey.hint(direction: "across"))
    }

    // MARK: The deck and the verb row

    func test_deckKeys_nameTheirLetterOrTheirAct() {
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.letter("Q"), rebusOpen: false), "Q")
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.backspace, rebusOpen: false), Copy.solve.keys.delete)
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.rebus, rebusOpen: false), Copy.solve.rebus.start)
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.rebus, rebusOpen: true), Copy.solve.rebus.commit)
    }

    func test_verbRow_names() {
        XCTAssertEqual(ClueSpeech.previousClueKey, Copy.solve.previousClue)
        XCTAssertEqual(ClueSpeech.nextClueKey, Copy.solve.nextClue)
        XCTAssertEqual(ClueSpeech.reactKey, Copy.room.reactions.react)
        XCTAssertEqual(ClueSpeech.reactKeyValue(open: true), Copy.room.reactions.isOpen)
        XCTAssertEqual(ClueSpeech.reactKeyValue(open: false), "", "a closed fan has no value")
        XCTAssertEqual(ClueSpeech.reactWith("🔥"), Copy.room.reactions.send(emoji: "🔥"))
    }

    // MARK: The clue list

    func test_listRow_readsTheSpokenClueName_notTheTag_A6() {
        XCTAssertEqual(
            ClueSpeech.listRow(number: 6, isAcross: true, clue: "The one who leaves"),
            Copy.solve.speech.clue(label: label(6, true), clue: "The one who leaves"))
        XCTAssertEqual(
            ClueSpeech.listRow(number: 12, isAcross: false, clue: "Giver, no strings"),
            Copy.solve.speech.clue(label: label(12, false), clue: "Giver, no strings"))
        XCTAssertNotEqual(label(6, true), Copy.solve.clueTag(number: 6, direction: "across"))
    }

    /// A linked row says so straight after its name (design/solve/SALIENCE.md Y20), friends on
    /// the board or not: the row's own fact decides, and the tint shows the same.
    func test_Y20_aRowYourClueNamesSaysSo_andNoOtherDoes() {
        let book = ClueBook(
            across: [
                ClueEntry(number: 1, text: "See 3-Across", cells: [0, 1], isAcross: true),
                ClueEntry(number: 3, text: "Canyon reply", cells: [2, 3], isAcross: true),
            ], down: [])
        let rows = ClueBrowserList.rows(
            book.across, selection: GridSelection(cell: 0, isAcross: true), filled: [],
            referenced: book.referencedIds(for: book.across[0]))
        XCTAssertEqual(
            rows.map(ClueSpeech.listRow),
            [
                Copy.solve.speech.clue(label: label(1, true), clue: "See 3-Across"),
                Copy.solve.speech.linkedClue(label: label(3, true), clue: "Canyon reply"),
            ])
    }
}
