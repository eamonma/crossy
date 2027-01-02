// The file of what somebody has written on a page (PageShelf): kept on the iPad for one game and one account, and gone with
// either.

import CoreGraphics
import CrossyPen
import XCTest

@testable import CrossyUI

final class PageShelfTests: XCTestCase {
    private var folder = URL(fileURLWithPath: "/")

    override func setUp() async throws {
        folder = FileManager.default.temporaryDirectory.appendingPathComponent("page-shelf-\(UUID().uuidString)")
    }
    override func tearDown() async throws { try? FileManager.default.removeItem(at: folder) }

    /// A shelf that the rooms of two people have asked for their pages.
    private func opened() async -> PageShelf {
        let shelf = PageShelf(folder: folder)
        for account in ["ana", "ben", ".."] { _ = await shelf.marks(game: "g-0", account: account) }
        return shelf
    }

    private func stroke(_ count: Int = 40, began: Double = 1000) -> PenStroke {
        PenStroke(
            began: began,
            points: (0..<count).map { PenPoint(x: Double($0) * 2, y: Double($0 % 7), time: Double($0) / 120, force: 0.8) })
    }
    private var marks: [PageMark] {
        [
            PageMark(.ring(clue: "53A", isLarge: false, around: CGSize(width: 120, height: 48)), [stroke()]),
            PageMark(.note(clue: "18A", isLarge: true, at: .end), [stroke(), stroke(began: 1001.5)]),
            PageMark(.board, [stroke()]),
        ]
    }
    private func files() -> [String] {
        (FileManager.default.enumerator(atPath: folder.path)?.allObjects as? [String] ?? []).filter { $0.hasSuffix(".json") }.sorted()
    }

    func test_whatIsKeptComesBack() async throws {
        let (shelf, marks) = (await opened(), marks)
        await shelf.keep(marks, game: "g-1", account: "ana")
        let back = await PageShelf(folder: folder).marks(game: "g-1", account: "ana")
        XCTAssertEqual(back.map(\.place), marks.map(\.place))
        XCTAssertEqual(back.map(\.strokes.count), [1, 2, 1])
        XCTAssertEqual(back[1].strokes[1].began, 1.5, accuracy: 0.01)
        XCTAssertEqual(back[0].strokes.frame.width, marks[0].strokes.frame.width, accuracy: 0.2)
    }

    func test_eachGameAndEachAccountHasItsOwn() async {
        let (shelf, marks) = (await opened(), marks)
        await shelf.keep(marks, game: "g-1", account: "ana")
        let other = await shelf.marks(game: "g-2", account: "ana")
        let somebody = await shelf.marks(game: "g-1", account: "ben")
        XCTAssertTrue(other.isEmpty && somebody.isEmpty)
    }

    func test_nothingLeftOnThePageLeavesNoFile() async {
        let (shelf, marks) = (await opened(), marks)
        await shelf.keep(marks, game: "g-1", account: "ana")
        XCTAssertEqual(files(), ["ana/g-1.json"])
        await shelf.keep([], game: "g-1", account: "ana")
        XCTAssertEqual(files(), [])
    }

    func test_aGameThatHasLeftTheListLeavesNoPage() async {
        let (shelf, marks) = (await opened(), marks)
        for game in ["g-1", "g-2"] { await shelf.keep(marks, game: game, account: "ana") }
        await shelf.keep(marks, game: "g-9", account: "ben")
        await shelf.keepOnly(games: ["g-2"], account: "ana")
        XCTAssertEqual(files(), ["ana/g-2.json", "ben/g-9.json"])
    }

    func test_signingOutLeavesNothing() async {
        let (shelf, marks) = (await opened(), marks)
        await shelf.keep(marks, game: "g-1", account: "ana")
        await shelf.forget()
        XCTAssertEqual(files(), [])
        // The room was still open, and keeps its page as it goes.
        await shelf.keep(marks, game: "g-1", account: "ana")
        XCTAssertEqual(files(), [])
    }

    func test_anIdThatIsNoNameIsKeptNowhere() async {
        let (shelf, marks) = (await opened(), marks)
        for id in ["../ben", "", "a/b", "."] { await shelf.keep(marks, game: id, account: "ana") }
        await shelf.keep(marks, game: "g-1", account: "..")
        XCTAssertEqual(files(), [])
    }

    func test_aFileThatCannotBeReadIsAnEmptyPage_andAMarkIsLeftOut() async throws {
        let home = folder.appendingPathComponent("ana")
        try FileManager.default.createDirectory(at: home, withIntermediateDirectories: true)
        try Data("not a page".utf8).write(to: home.appendingPathComponent("g-1.json"))
        try Data(#"{"version":1,"marks":[{"note":"1A","at":"over","lines":[[0,1,1,0,1]]},{"lines":[[0,1,1,0,1]]},{"lines":[[1,2]]}]}"#.utf8)
            .write(to: home.appendingPathComponent("g-2.json"))
        let shelf = await opened()
        let (one, two) = (await shelf.marks(game: "g-1", account: "ana"), await shelf.marks(game: "g-2", account: "ana"))
        XCTAssertTrue(one.isEmpty)
        XCTAssertEqual(two.map(\.place), [.board])
    }

    /// A word of five letters is a few thousand bytes, as heard from a pen 240 times a second.
    func test_aWordIsSmall() throws {
        let strokes = (0..<10).map { at in
            PenStroke(
                began: Double(at) * 0.4,
                points: (0..<60).map { PenPoint(x: Double($0) * 0.3, y: Double($0) * 0.2, time: Double($0) / 240) })
        }
        let data = try JSONEncoder().encode(PageFile(marks: [.init(PageMark(.board, strokes))]))
        XCTAssertLessThan(data.count, 6000)
    }
}
