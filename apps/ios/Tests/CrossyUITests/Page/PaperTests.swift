// The page somebody writes on (Paper): a ring is said to be taken and then asks, a note is only kept, and the hand is the one
// that writes on the board.

import CoreGraphics
import CrossyPen
import XCTest

@testable import CrossyUI

@MainActor
final class PaperTests: XCTestCase {
    private let clues = ClueBook(
        across: [
            ClueEntry(number: 1, text: "Fail to mention", cells: [0, 1], isAcross: true),
            ClueEntry(number: 5, text: "Wizards", cells: [2, 3], isAcross: true),
        ], down: [])
    private var defaults = UserDefaults.standard
    private var mayWrite = true

    override func setUp() async throws {
        defaults = try XCTUnwrap(UserDefaults(suiteName: "PaperTests"))
        defaults.removePersistentDomain(forName: "PaperTests")
    }

    private func hand() -> BoardPen {
        let puzzle = GridPuzzle(rows: 2, cols: 2, blocks: [])
        return BoardPen(
            room: .init(
                value: { _ in nil }, hand: { _ in nil }, isMine: { _ in false }, isGuess: { _ in false },
                mayWrite: { self.mayWrite }, isLive: { true }),
            selection: SelectionModel(store: .init(), puzzle: puzzle), reader: { nil })
    }

    private func paper(_ hand: BoardPen? = nil) -> Paper {
        let paper = Paper(hand: hand ?? self.hand(), defaults: defaults)
        let items = PageType.set(
            clues.across.map(PageType.Entry.init),
            in: PageType.columns(1, in: CGRect(x: 32, y: 84, width: 300, height: 400), gap: 0),
            sizes: .init(most: 14, least: 14, turned: 14))
        paper.stands(
            PageNow(
                items: items, head: nil, board: CGRect(x: 518, y: 84, width: 660, height: 660),
                paper: CGRect(x: 8, y: 76, width: 1194, height: 740)))
        paper.canAsk = { _ in true }
        return paper
    }

    private func ring(_ clue: String, on paper: Paper) throws -> PenStroke {
        var hand = PageHand("ring")
        return hand.ring(try XCTUnwrap(paper.page.item(clue)?.print.all))
    }
    private let line = PenStroke(
        began: 0, points: (0...10).map { PenPoint(x: 600 + Double($0) * 4, y: 760, time: Double($0) / 100) })

    func test_aRingIsSaidToBeTaken_andThenTheMenuOpensAtIt() async throws {
        let paper = paper()
        paper.draw(try ring("5A", on: paper), .lifted)
        XCTAssertNotNil(paper.taken, "the page says so at once")
        XCTAssertNil(paper.asking)
        await waitForUI("the menu") { paper.asking != nil }
        XCTAssertEqual(paper.asking?.clue, "5A")
        let round = try XCTUnwrap(paper.page.item("5A")?.print.all)
        XCTAssertTrue(try XCTUnwrap(paper.asking?.at).contains(round.insetBy(dx: 3, dy: 3)))
        await waitForUI("the words to go") { paper.taken == nil }
        XCTAssertEqual(paper.marks.all.compactMap(\.ringed), ["5A"], "the line stays")
    }

    func test_whereNobodyCanBeAskedARingIsOnlyAMark() throws {
        let paper = paper()
        paper.canAsk = { _ in false }
        paper.draw(try ring("5A", on: paper), .lifted)
        XCTAssertNil(paper.taken)
        XCTAssertEqual(paper.marks.all.count, 1)
    }

    /// Said to somebody who writes here and has never ringed a clue, and never again.
    func test_thePageSaysWhatARingIsFor_untilThereHasBeenOne() throws {
        let paper = paper()
        XCTAssertFalse(paper.saysWhatARingIs)
        paper.draw(line, .lifted)
        XCTAssertTrue(paper.saysWhatARingIs)
        paper.draw(try ring("1A", on: paper), .lifted)
        XCTAssertFalse(paper.saysWhatARingIs)
        let next = self.paper()
        next.draw(line, .lifted)
        XCTAssertFalse(next.saysWhatARingIs)
    }

    func test_somebodyWhoMayNotWriteLeavesNothing() {
        mayWrite = false
        let paper = paper()
        paper.draw(line, .drawing)
        paper.draw(line, .lifted)
        XCTAssertNil(paper.line)
        XCTAssertTrue(paper.marks.all.isEmpty)
    }

    func test_aPressOfThePenGoesToTheClue_andKeepsNothing() throws {
        let paper = paper()
        var pressed: [String] = []
        paper.press = { pressed.append($0) }
        let at = try XCTUnwrap(paper.page.item("5A")?.words.first)
        paper.pressed(PenStroke(began: 0, points: [PenPoint(x: at.midX, y: at.midY, time: 0)]))
        XCTAssertEqual(pressed, ["5A"])
        XCTAssertTrue(paper.marks.all.isEmpty)
    }

    /// The tip is down on the board and the page at once, and a finger has both as soon as it is up.
    func test_thePenIsTheBoards() {
        let hand = hand()
        let paper = paper(hand)
        paper.comesDown()
        XCTAssertTrue(hand.isDown && paper.isPenDown)
        paper.draw(line, .drawing)
        paper.draw(line, .lifted)
        paper.goesUp()
        XCTAssertFalse(hand.isDown || paper.isPenDown)
    }

    /// A quick short touch is a press on a clue, and ink in the white, where a letter has short bars.
    func test_aPressIsOneOnAClue() throws {
        let paper = paper()
        let at = try XCTUnwrap(paper.page.item("5A")?.words.first)
        XCTAssertTrue(paper.takesPress(at: (at.midX, at.midY)))
        XCTAssertFalse(paper.takesPress(at: (paper.page.paper.maxX - 1, paper.page.paper.maxY - 1)))
    }

    func test_whatIsWrittenIsThereWhenTheRoomIsOpenedAgain() async {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("paper-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: folder) }
        let kept = PageKept(shelf: PageShelf(folder: folder), game: "g-1", account: "ana")
        let paper = paper()
        await paper.open(kept)
        paper.draw(line, .lifted)
        paper.leaves()
        let file = folder.appendingPathComponent("ana/g-1.json")
        await waitForUI("the file") { FileManager.default.fileExists(atPath: file.path) }
        let again = self.paper()
        await again.open(kept)
        XCTAssertEqual(again.marks.all.map(\.place), [.board])
    }

    func test_aFriendsRingIsDrawnOnce_andGoesWithTheQuestion() {
        let paper = paper()
        let bee = RosterMember(
            userId: "bee", displayName: "Bee", wireColor: "#7F77DD", avatarUrl: nil, isHost: false, isSpectator: false,
            connected: true)
        paper.follow(["5A": AskMark(people: [bee])], isStill: false)
        let since = paper.friends.first?.since
        XCTAssertNotNil(since)
        paper.follow(["5A": AskMark(people: [bee]), "1A": AskMark(people: [bee])], isStill: false)
        XCTAssertEqual(paper.friends.first { $0.clue == "5A" }?.since, since, "it is not drawn again for another")
        paper.follow(["1A": AskMark(people: [bee])], isStill: true)
        XCTAssertEqual(paper.friends.map(\.clue), ["1A"])
        paper.follow([:], isStill: true)
        XCTAssertTrue(paper.friends.isEmpty)
        XCTAssertFalse(paper.isMoving)
    }
}
