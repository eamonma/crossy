import XCTest

@testable import CrossyUI

// The list behind Rooms and Puzzles: reading it again keeps what is on screen and says when it could
// not, and a puzzle that a link names is looked for to the end of the library before anyone is told it
// is not there.

private struct Row: Identifiable, Equatable, Sendable { let id: Int }

/// A server with a list of rows, handed out two at a time.
@MainActor
private final class Shelf {
    var ids: [Int]
    var fails = false
    private(set) var reads: [String?] = []

    init(_ ids: [Int]) { self.ids = ids }

    func page(_ before: String?) async -> Result<PagedList<Row>.Page, ArrivalFailure> {
        reads.append(before)
        if fails { return .failure(.offline) }
        let from = before.flatMap(Int.init) ?? 0
        let rows = ids.dropFirst(from).prefix(2).map(Row.init)
        return .success(.init(rows: rows, nextBefore: from + 2 < ids.count ? "\(from + 2)" : nil))
    }
}

@MainActor
final class PagedListTests: XCTestCase {
    private func ids(_ list: PagedList<Row>) -> [Int] { list.rows.map(\.id) }

    func test_aFailedReadingKeepsTheRowsAndIsSaid_untilOneLands() async {
        let shelf = Shelf([1, 2])
        let list = PagedList<Row>()
        await list.reload(shelf.page)
        shelf.fails = true

        await list.reload(shelf.page)
        XCTAssertEqual(ids(list), [1, 2])
        XCTAssertEqual(list.failure, .offline)

        shelf.fails = false
        shelf.ids = [3, 1, 2]
        await list.reload(shelf.page)
        XCTAssertEqual(ids(list), [3, 1])
        XCTAssertNil(list.failure)
    }

    func test_readingAgainGoesAsFarDownAsBefore() async {
        let shelf = Shelf([1, 2, 3, 4, 5, 6])
        let list = PagedList<Row>()
        await list.reload(shelf.page)
        await list.loadMore(shelf.page)
        XCTAssertEqual(ids(list), [1, 2, 3, 4])

        await list.reload(shelf.page)
        XCTAssertEqual(ids(list), [1, 2, 3, 4], "somebody partway down stays there")
        XCTAssertEqual(list.nextBefore, "4")
        await list.loadMore(shelf.page)
        XCTAssertEqual(ids(list), [1, 2, 3, 4, 5, 6])
        XCTAssertNil(list.nextBefore)
    }

    func test_aFailedNextPageIsAskedForAgain_andIsNotTheListsFailure() async {
        let shelf = Shelf([1, 2, 3])
        let list = PagedList<Row>()
        await list.reload(shelf.page)
        shelf.fails = true
        await list.loadMore(shelf.page)
        XCTAssertNil(list.failure)
        XCTAssertEqual(ids(list), [1, 2])
        shelf.fails = false
        await list.loadMore(shelf.page)
        XCTAssertEqual(ids(list), [1, 2, 3])
    }

    func test_aReadingItsScreenAbandonedSaysNothing() async {
        let list = PagedList<Row>()
        let task = Task {
            await list.reload { _ in
                // Cancelled: the request ends as a failure, and is nobody's to read.
                withUnsafeCurrentTask { $0?.cancel() }
                return .failure(.offline)
            }
        }
        _ = await task.value
        XCTAssertNil(list.failure)
        XCTAssertFalse(list.loaded, "the next one draws the list")
    }

    func test_theLatestReadingWins() async {
        let shelf = Shelf([7])
        let list = PagedList<Row>()
        let landed = await list.reload { _ in
            // Overtaken while it was out.
            await list.reload(shelf.page)
            return .failure(.offline)
        }
        XCTAssertFalse(landed)
        XCTAssertEqual(ids(list), [7])
        XCTAssertNil(list.failure)
    }

    func test_aRowLookedForIsReadDownTo() async {
        let shelf = Shelf([1, 2, 3, 4, 5, 6])
        let list = PagedList<Row>()
        let landed = await list.reload(reaching: 4, shelf.page)
        XCTAssertTrue(landed)
        XCTAssertTrue(list.has(4))
        XCTAssertEqual(ids(list), [1, 2, 3, 4], "and no further")
    }

    func test_aRowThatIsNotThereIsOnlySaidToBeMissingAtTheListsEnd() async {
        let shelf = Shelf([1, 2, 3])
        let list = PagedList<Row>()
        let landed = await list.reload(reaching: 9, shelf.page)
        XCTAssertTrue(landed)
        XCTAssertFalse(list.has(9))
        XCTAssertNil(list.nextBefore)

        shelf.fails = true
        let unread = await list.reload(reaching: 9, shelf.page)
        XCTAssertFalse(unread, "a list that could not be read says nothing about a row")
    }

    func test_theListIsReadAgainOnComingBack_notAfterAGlance() {
        var front = ReturnToFront()
        XCTAssertFalse(front.isBack(.front), "a launch is not a return")
        XCTAssertFalse(front.isBack(.glance))
        XCTAssertFalse(front.isBack(.front))
        XCTAssertFalse(front.isBack(.glance))
        XCTAssertFalse(front.isBack(.behind))
        XCTAssertFalse(front.isBack(.glance))
        XCTAssertTrue(front.isBack(.front))
        XCTAssertFalse(front.isBack(.front), "once")
    }
}
