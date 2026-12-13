import CoreGraphics
import CrossyProtocol
import XCTest

@testable import CrossyUI

// The reaction key in the endgame room (owner rulings 2026-12-12). It is a glass circle leading
// the room's one bar, and opening it divides the transport's glass into the five (the bar's
// geometry is EndgameDockTests'); at rest a press on a square opens the fan there (D). Every home fires through one target rule. PROTOCOL.md section 9: a `react` carries
// one cell and the sticker lands on it, so the rule always names a word's square.

@available(iOS 17.0, macOS 14.0, *)
final class EndgameReactionsTests: XCTestCase {
    // MARK: The target rule

    func test_target_aPressedSquareWinsOverEverything() {
        XCTAssertEqual(
            EndgameReactionTarget.cell(
                pressed: 40, storyWord: [1, 2, 3], storyFrom: 2, lit: [7, 8], moment: [9], cursor: 0),
            40)
    }

    func test_target_anOpenWordLandsOnTheSquareItOpenedFrom() {
        XCTAssertEqual(
            EndgameReactionTarget.cell(
                pressed: nil, storyWord: [10, 11, 12, 13], storyFrom: 12, lit: [7], moment: [7],
                cursor: 0),
            12)
    }

    func test_target_anOpenWordWithoutASquareLandsOnItsMiddle() {
        XCTAssertEqual(
            EndgameReactionTarget.cell(
                pressed: nil, storyWord: [10, 11, 12, 13, 14], storyFrom: nil, lit: [], moment: [],
                cursor: 0),
            12)
        // Of two middles, the later.
        XCTAssertEqual(
            EndgameReactionTarget.cell(
                pressed: nil, storyWord: [10, 11, 12, 13], storyFrom: nil, lit: [], moment: [],
                cursor: 0),
            12)
    }

    func test_target_anOpenWordIgnoresASquareOutsideIt() {
        XCTAssertEqual(
            EndgameReactionTarget.cell(
                pressed: nil, storyWord: [10, 11, 12], storyFrom: 99, lit: [], moment: [], cursor: 0),
            11)
    }

    func test_target_onPaper_theWordTheLineLightsLandsOnItsMiddle() {
        XCTAssertEqual(
            EndgameReactionTarget.cell(
                pressed: nil, storyWord: nil, storyFrom: nil, lit: [20, 21, 22, 23], moment: [5],
                cursor: 0),
            22)
    }

    func test_target_withNothingLit_theMomentsWord() {
        XCTAssertEqual(
            EndgameReactionTarget.cell(
                pressed: nil, storyWord: nil, storyFrom: nil, lit: [], moment: [3, 4, 5], cursor: 0),
            4)
    }

    func test_target_withNothingOnThePage_theRoomCursorIsTheLastResort() {
        XCTAssertEqual(
            EndgameReactionTarget.cell(
                pressed: nil, storyWord: nil, storyFrom: nil, lit: [], moment: [], cursor: 17),
            17)
    }

    // The moment's word: the nearest row at or above the line that names squares. At the end,
    // the row that finished the board.
    func test_theMomentsWord_isTheNearestRowAtOrAboveTheLineThatNamesSquares() {
        let clue = EndgameClue(number: 1, direction: .across)
        let rows: [EndgameRow] = [
            .word(t: 1, event: 0, words: [EndgameRowWord(clue: clue, cells: [0, 1, 2], chips: [])]),
            .word(t: 2, event: 1, words: [EndgameRowWord(clue: clue, cells: [5, 6], chips: [])]),
            .end(t: 3),
        ]
        XCTAssertEqual(EndgameReactionTarget.momentWord(rows, line: 2), [5, 6])
        XCTAssertEqual(EndgameReactionTarget.momentWord(rows, line: 1), [5, 6])
        XCTAssertEqual(EndgameReactionTarget.momentWord(rows, line: 0), [0, 1, 2])
        XCTAssertEqual(EndgameReactionTarget.momentWord(rows, line: -1), [])
        XCTAssertEqual(EndgameReactionTarget.momentWord(rows, line: 9), [5, 6], "past the end: the end")
        XCTAssertEqual(EndgameReactionTarget.momentWord([.end(t: 0)], line: 0), [])
    }

    // The ringed square, said for a screen reader: the endgame has no cursor to read.
    func test_theTargetSquare_isSpokenByRowAndColumn() {
        XCTAssertEqual(ClueSpeech.reactLandsOn(cell: 17, cols: 15), "Lands on row 2, column 3")
        XCTAssertEqual(ClueSpeech.reactLandsOn(cell: 0, cols: 15), "Lands on row 1, column 1")
    }

    // The ring sits on the square the camera draws: the frame and the hit test agree.
    func test_theRingsSquare_isTheSquareTheCameraDraws() {
        let layout = SolveLayout.make(screen: phones[0].screen, safeArea: phones[0].safeArea)
        let camera = EndgameRoomReactions.stageCamera(layout: layout, rows: 15, cols: 15)
        for cell in [0, 17, 112, 224] {
            let frame = camera.frame(of: cell, cols: 15)
            XCTAssertEqual(camera.cell(at: CGPoint(x: frame.midX, y: frame.midY), rows: 15, cols: 15), cell)
            XCTAssertEqual(frame.width, GridModule.unit * camera.scale, accuracy: 1e-9)
        }
    }

    // MARK: Rigs

    func test_aRigsScript_namesTheReactionHomes() {
        XCTAssertEqual(EndgameCommand.scripted("react"), .react(cell: nil, slot: nil))
        XCTAssertEqual(EndgameCommand.scripted("react:2"), .react(cell: nil, slot: 2))
        XCTAssertEqual(EndgameCommand.scripted("press:120"), .react(cell: 120, slot: nil))
        XCTAssertEqual(EndgameCommand.scripted("press:120:3"), .react(cell: 120, slot: 3))
        XCTAssertEqual(EndgameCommand.scripted("word:40"), .openWord(cell: 40))
        XCTAssertEqual(EndgameCommand.scripted("hold:3"), .holdWord(step: 3))
        XCTAssertEqual(EndgameCommand.scripted("hold"), .hold(true))
        XCTAssertNil(EndgameCommand.scripted("shake"))
    }

    // MARK: D, a press on a square at rest

    // During play a still press is the hold for 2x (ENDGAME-SURFACE.md section 2.6), so the fan
    // never opens under it. Paused or finished, a press opens the fan at the square.
    func test_press_opensTheFanAtRestOnly_neverDuringPlay() {
        XCTAssertFalse(EndgameReactionPress.opens(playing: true, wordOpen: false, enabled: true))
        XCTAssertTrue(EndgameReactionPress.opens(playing: false, wordOpen: false, enabled: true))
    }

    // Story has the page while a word is open: its own touches and its replay's hold.
    func test_press_opensNothing_whileAWordIsOpen() {
        XCTAssertFalse(EndgameReactionPress.opens(playing: false, wordOpen: true, enabled: true))
        XCTAssertFalse(EndgameReactionPress.opens(playing: true, wordOpen: true, enabled: true))
    }

    // The key yields to the check vote card; a press does too.
    func test_press_opensNothing_whileTheKeyTakesNoTouch() {
        XCTAssertFalse(EndgameReactionPress.opens(playing: false, wordOpen: false, enabled: false))
    }

    func test_press_waitsLongerThanATap() {
        XCTAssertEqual(EndgameReactionPress.delay, 0.35)
        XCTAssertGreaterThan(EndgameReactionPress.delay, EndgameTouch.tapTime)
    }

    // The fan floats over the pressed square, clear of the finger; under it when the square is
    // too near the board's top to fit above; never off the screen's sides.
    func test_press_theFanStandsOverTheSquare_onScreen() {
        let bounds = CGRect(x: 0, y: 0, width: 390, height: 600)
        let count = 5
        let square = CGRect(x: 180, y: 300, width: 24, height: 24)
        let capsule = EndgameReactionPress.capsule(square: square, bounds: bounds, top: 100, count: count)
        XCTAssertEqual(capsule.width, ReactionFanLayout.width(count: count))
        XCTAssertEqual(capsule.height, ReactionFanLayout.height)
        XCTAssertLessThan(capsule.maxY, square.minY, "above the square")
        XCTAssertEqual(capsule.midX, square.midX, accuracy: 1e-9)

        let high = CGRect(x: 180, y: 110, width: 24, height: 24)
        let under = EndgameReactionPress.capsule(square: high, bounds: bounds, top: 100, count: count)
        XCTAssertGreaterThan(under.minY, high.maxY, "under a square near the top")

        for x in [CGFloat(0), 4, 360, 380] {
            let edge = CGRect(x: x, y: 300, width: 10, height: 10)
            let c = EndgameReactionPress.capsule(square: edge, bounds: bounds, top: 100, count: count)
            XCTAssertGreaterThanOrEqual(c.minX, bounds.minX + 12, "x \(x)")
            XCTAssertLessThanOrEqual(c.maxX, bounds.maxX - 12, "x \(x)")
        }
    }

    // MARK: Phones

    private let phones: [(name: String, screen: CGSize, safeArea: SolveSafeArea)] = [
        ("iPhone 17e", CGSize(width: 390, height: 844), SolveSafeArea(top: 103, bottom: 34)),
        ("iPhone 17 Pro Max", CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
    ]

    // B and B' (the react segment inside the transport's capsule, and a second key in Story's
    // glass) retired with the one bar (owner ruling 2026-12-12): the circle, the transport's
    // faces and the five are EndgameDockTests'.
}
