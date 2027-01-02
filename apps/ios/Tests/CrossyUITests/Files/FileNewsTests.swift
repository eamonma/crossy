import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// What is said of files that were opened, in the website's words.

final class FileNewsTests: XCTestCase {
    private func added(_ id: String = "p", duplicate: Bool = false, _ leftOut: [String] = []) -> Result<PuzzleView, FileRefusal> {
        .success(PuzzleView(puzzleId: id, puzzle: .blank, duplicate: duplicate, leftOut: leftOut))
    }
    private func refused(_ code: APIErrorCode) -> Result<PuzzleView, FileRefusal> { .failure(.server(code)) }

    func test_oneFileThatCameWhole_needsNoWords() {
        let news = FileNews([("a.puz", added())])
        XCTAssertEqual(news.lines, [])
        XCTAssertNil(news.head)
        XCTAssertEqual(news.puzzleIds, ["p"])
        XCTAssertEqual(news.sentence, Copy.create.add.added(count: 1))
    }

    func test_aPuzzleTheyHadAlready_isSaid_andWhatWasLeftOutOfANewOne() {
        let had = FileNews([("a.puz", added(duplicate: true, ["shades"]))])
        XCTAssertEqual(had.lines.map(\.says), [Copy.create.add.already])
        XCTAssertFalse(had.isFailure)
        let new = FileNews([("a.puz", added("p", ["shades", "pictures"]))])
        XCTAssertEqual(
            new.lines.map(\.says),
            [Copy.create.add.without(things: CopyList.names([Copy.create.left.shades, Copy.create.left.pictures]))])
    }

    func test_ofSeveral_theRefusedComeFirst_underHowManyWereAdded() {
        let news = FileNews([
            ("a.puz", added("1", ["letters"])), ("b.puz", refused(.fileDamaged)), ("c.puz", added("2")),
        ])
        XCTAssertEqual(news.head, "\(Copy.create.add.added(count: 2)) · \(Copy.create.add.notAdded(count: 1))")
        XCTAssertEqual(news.lines.map(\.file), ["b.puz", "a.puz"])
        XCTAssertEqual(news.lines.map(\.isRefusal), [true, false])
        XCTAssertTrue(news.hasRefusals)
        XCTAssertFalse(FileNews([("a.puz", added("1", ["letters"]))]).hasRefusals)
        XCTAssertEqual(news.puzzleIds, ["1", "2"])
        XCTAssertEqual(FileNews([("a", refused(.diagramless)), ("b", refused(.barredGrid))]).head, Copy.create.add.noneAdded)
    }

    func test_oneRefusedFile_isSaidByItsReason_whereverTheyAre() {
        let news = FileNews([("a.puz", refused(.puzzleLocked))])
        XCTAssertNil(news.head)
        XCTAssertEqual(news.sentence, Copy.create.file.locked)
        XCTAssertTrue(news.isFailure)
        XCTAssertFalse(news.canTryAgain)
        XCTAssertTrue(FileNews([("a.puz", .failure(.offline))]).canTryAgain)
    }

    func test_everythingLeftOutHasWordsOfItsOwn_andANewNameIsSaidOnceAsSomething() {
        let all = LeftOut.allCases.map { FileNews.without([$0.rawValue]) }
        XCTAssertEqual(Set(all).count, LeftOut.allCases.count)
        let other = Copy.create.add.without(things: Copy.create.left.other)
        XCTAssertFalse(all.contains(other))
        XCTAssertEqual(FileNews.without(["new", "newer"]), other)
        XCTAssertNil(FileNews.without([]))
    }

    func test_eachRefusalIsSaidByName() {
        let codes: [APIErrorCode] = [
            .validation, .fileTooBig, .fileDamaged, .puzzleLocked, .solutionMissing, .notACrossword, .barredGrid,
            .cluesMismatch, .unsolvableCell, .rebusTooLong, .oversizeGrid, .ambiguousSolution, .degenerateGrid,
            .diagramless, .fullAccountRequired, .unauthorized,
        ]
        let sentences = codes.map { FileRefusal.server($0).sentence } + [
            FileRefusal.offline.sentence, FileRefusal.unreadable.sentence, FileRefusal.otherFormat(".pdf").sentence,
        ]
        XCTAssertEqual(Set(sentences).count, sentences.count)
        XCTAssertFalse(sentences.contains(Copy.create.error.notAdded))
        XCTAssertEqual(FileRefusal.server(nil).sentence, Copy.create.error.notAdded)
        XCTAssertEqual(FileRefusal.server(.internalError).sentence, Copy.create.error.notAdded)
    }

    func test_aRefusalSaysWhatItKnows() {
        XCTAssertEqual(FileRefusal.server(.fileDamaged, clues: 12).sentence, Copy.create.file.cutShort(count: 12))
        XCTAssertEqual(FileRefusal.server(.fileDamaged, clues: 0).sentence, Copy.create.file.damaged)
        XCTAssertEqual(
            FileRefusal.server(.notACrossword, kind: "sudoku").sentence, Copy.create.file.otherKind(kind: "sudoku"))
    }
}

extension ClientPuzzle {
    static let blank = ClientPuzzle(
        rows: 1, cols: 1, blocks: [], circles: [], shadedCircles: nil, clues: Clues(across: [], down: []))
}
