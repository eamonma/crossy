import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The clue as the word view's title (ENDGAME-SURFACE.md section 8): semibold at 22, balanced,
// stepping down to 20 and then 17 only when it would run past three lines; a blank kept with its
// word, the last two words bound, and typewriter quotes set as the marks they mean, all of a kind
// or none. No word of the puzzle's text is changed.

final class EndgameClueTitleTests: XCTestCase {
    // MARK: The step-down

    func test_theTitleSteps_areTheScalesFrom22To17() {
        XCTAssertEqual(EndgameClueTitle.steps, [22, 20, 17])
    }

    /// The title's room is one height: three lines at 22 fit and four do not, four lines at 20 do
    /// not, and four at 17 do. So a clue takes 22 while it holds to three lines, 20 when three at
    /// 20 hold it, and 17 for a fourth line, and the page under the title never moves by more.
    func test_theTitleHoldsThreeLines_andStepsDownOnlyWhenItMust() {
        let room = EndgameClueTitle.room(scale: 1)
        XCTAssertGreaterThanOrEqual(room, 3 * StoryType.line(22, .headline))
        XCTAssertLessThan(room, 4 * StoryType.line(22, .headline))
        XCTAssertGreaterThanOrEqual(room, 3 * StoryType.line(20, .headline))
        XCTAssertLessThan(room, 4 * StoryType.line(20, .headline), "four lines at 20 go to 17")
        XCTAssertGreaterThanOrEqual(room, 4 * StoryType.line(17, .paragraph))
        XCTAssertLessThan(room, 5 * StoryType.line(17, .paragraph), "five at 17 are cut")
    }

    func test_theTitlesRoom_growsWithTheReadersTextSize() {
        XCTAssertEqual(
            EndgameClueTitle.room(scale: 1.35), EndgameClueTitle.room(scale: 1) * 1.35, accuracy: 1.01)
    }

    // MARK: Binding

    /// A blank stays with the word it belongs to (the one after it when it leads, the one before it
    /// otherwise), and the last two words are bound, so no line is a blank or a lone word.
    func test_aBlankStaysWithItsWord_andTheLastWordIsNeverAlone() {
        let nb = "\u{00A0}"
        XCTAssertEqual(EndgameClueText.set("___ of the Opera"), "___\(nb)of the\(nb)Opera")
        XCTAssertEqual(EndgameClueText.set("May the ___ be with you"), "May the\(nb)___ be with\(nb)you")
        XCTAssertEqual(EndgameClueText.set("Sol"), "Sol")
        XCTAssertEqual(EndgameClueText.set("See 17-Across"), "See 17-Across")
    }

    /// The fixtures hold the worst a real clue sends, so the title is set against them.
    func test_theFixturesHoldTheWorstClues() {
        let words = EndgameFixtures.room("seven").words
        func clue(_ number: Int, _ direction: Direction) -> String? {
            words.first { $0.clue == EndgameClue(number: number, direction: direction) }?.text
        }
        XCTAssertGreaterThanOrEqual(clue(25, .across)?.count ?? 0, 120)
        XCTAssertEqual(clue(41, .across)?.hasPrefix("___"), true)
        XCTAssertEqual(clue(5, .across)?.hasPrefix("\""), true)
        XCTAssertEqual(clue(31, .across), "See 17-Across")
        XCTAssertEqual(clue(46, .across), "Sol")
    }

    /// Stills show the real head, so every word of the demo room has clue prose to set.
    func test_everyWordOfTheDemoRoom_hasClueText() {
        for word in EndgameFixtures.room("seven").words {
            XCTAssertFalse((word.text ?? "").isEmpty, "\(word.clue)")
        }
    }

    func test_noWordOfTheCluesTextChanges() {
        for room in EndgameFixtures.all {
            for word in room.words {
                guard let text = word.text else { continue }
                let set = EndgameClueText.set(text)
                func letters(_ s: String) -> String {
                    String(s.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) }.map(Character.init))
                }
                XCTAssertEqual(letters(set), letters(text), text)
            }
        }
    }

    // MARK: Quotes

    func test_pairedDoubleQuotes_becomeOpeningAndClosingMarks() {
        XCTAssertEqual(
            EndgameClueText.quoted("\"The final frontier,\" per Captain Kirk"),
            "\u{201C}The final frontier,\u{201D} per Captain Kirk")
        XCTAssertEqual(
            EndgameClueText.quoted("\"___ Lisa\" (\"La Gioconda\")"),
            "\u{201C}___ Lisa\u{201D} (\u{201C}La Gioconda\u{201D})")
        XCTAssertEqual(
            EndgameClueText.set("\"The final frontier,\" per Captain Kirk"),
            "\u{201C}The final frontier,\u{201D} per Captain\u{00A0}Kirk")
    }

    func test_apostrophesAfterALetter_becomeApostrophes() {
        XCTAssertEqual(
            EndgameClueText.quoted("Don't Stop Believin' band"), "Don\u{2019}t Stop Believin\u{2019} band")
    }

    /// All of a kind or none: a clue whose marks do not all pair keeps every one as it came.
    func test_marksThatDoNotAllPair_areLeftAsTheyCame() {
        XCTAssertEqual(EndgameClueText.quoted("Rock 'n' roll's king"), "Rock 'n' roll's king")
        XCTAssertEqual(EndgameClueText.quoted("Say \"cheese"), "Say \"cheese")
        XCTAssertEqual(EndgameClueText.quoted("He said \"hi\"\" twice"), "He said \"hi\"\" twice")
        // Feet and inches: a double quote after a figure is an inch mark, never counted.
        XCTAssertEqual(EndgameClueText.quoted("5'10\" center, say"), "5'10\" center, say")
    }

    func test_marksAlreadyRight_andNoMarks_stay() {
        XCTAssertEqual(EndgameClueText.quoted("\u{201C}Hi\u{201D}"), "\u{201C}Hi\u{201D}")
        XCTAssertEqual(EndgameClueText.quoted("Sol"), "Sol")
    }
}
