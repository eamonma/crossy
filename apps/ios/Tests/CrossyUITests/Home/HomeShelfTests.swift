import XCTest

@testable import CrossyUI

// The list at the left of a wide home: which room is at the table beside it, what a search finds, and where the
// arrow keys go.

private func member(_ name: String) -> RoomCardMember {
    RoomCardMember(userId: name.lowercased(), name: name, avatarUrl: nil, isHost: false, isSpectator: false)
}

/// `played`: hours ago.
private func room(
    _ id: String, name: String? = nil, title: String? = nil, people: [String] = ["Ada"], played: Int = 1,
    solved: Bool = false, ended: Bool = false
) -> RoomCardModel {
    let time = Date(timeIntervalSinceNow: -Double(played) * 3600).ISO8601Format()
    return RoomCardModel(
        gameId: id, name: name ?? id, puzzleTitle: title, rows: 5, cols: 5, mask: [], memberCount: people.count,
        createdBy: "ada", createdAt: time, completedAt: solved ? time : nil, abandonedAt: ended ? time : nil,
        lastActivityAt: time, members: people.map(member), inviteCode: nil)
}

@MainActor
private final class Server {
    var rooms: [RoomCardModel]
    var fails = false
    private(set) var reads = 0
    private let each: Int

    init(_ rooms: [RoomCardModel], each: Int = 50) { (self.rooms, self.each) = (rooms, each) }

    func page(_ before: String?) async -> Result<RoomsPage, ArrivalFailure> {
        reads += 1
        if fails { return .failure(.offline) }
        let from = before.flatMap(Int.init) ?? 0
        return .success(
            RoomsPage(
                rooms: Array(rooms.dropFirst(from).prefix(each)),
                nextBefore: from + each < rooms.count ? "\(from + each)" : nil))
    }
}

@MainActor
final class HomeShelfTests: XCTestCase {
    private func shelf(_ rooms: [RoomCardModel]) async -> HomeShelf {
        let shelf = HomeShelf()
        await shelf.reload(reaching: nil, Server(rooms).page)
        return shelf
    }

    // MARK: The shelves

    func test_inProgressThenSolvedThenEnded() async {
        let shelf = await shelf([room("s", played: 1, solved: true), room("a", played: 2), room("e", ended: true), room("b", played: 3)])
        XCTAssertEqual(shelf.live.map(\.gameId), ["a", "b"])
        XCTAssertEqual(shelf.solved.map(\.gameId), ["s"])
        XCTAssertEqual(shelf.ended.map(\.gameId), ["e"])
    }

    // MARK: The table

    func test_atFirstTheTableIsTheRoomPlayedLast_solvedOrNot() async {
        let shelf = await shelf([room("s", played: 1, solved: true), room("a", played: 2)])
        XCTAssertEqual(shelf.atTable(nil)?.gameId, "s")
    }

    func test_theTableIsTheChosenRoom_andTheLastPlayedForOneTheListDoesNotHave() async {
        let shelf = await shelf([room("a"), room("b", played: 2)])
        XCTAssertEqual(shelf.atTable("b")?.gameId, "b")
        XCTAssertEqual(shelf.atTable("just-joined")?.gameId, "a")
    }

    /// A search narrows the list and takes nothing off the table.
    func test_searchingLeavesTheTableAlone() async {
        let shelf = await shelf([room("a"), room("b")])
        shelf.wanted = "b"
        XCTAssertEqual(shelf.atTable("a")?.gameId, "a")
    }

    func test_noRooms_noTable() async {
        let shelf = await shelf([])
        XCTAssertNil(shelf.atTable(nil))
    }

    // MARK: Reading it again

    func test_aReadingSaysWhatWasThereAndWhatIs_inTheOrderTheyStand() async {
        let server = Server([room("s", solved: true), room("a", played: 2)])
        let shelf = HomeShelf()
        await shelf.reload(reaching: nil, server.page)
        server.rooms = [room("n"), room("s", solved: true)]
        let reading = await shelf.reload(reaching: nil, server.page)
        XCTAssertEqual(reading, RoomsReading(was: ["a", "s"], now: ["n", "s"], isWhole: true))
    }

    /// Nothing is known of a room further down than was read, so it is looked for: then it has gone or it has not.
    func test_theChosenRoomIsLookedForToTheEnd() async {
        let server = Server((0..<5).map { room("\($0)", played: $0) }, each: 2)
        let shelf = HomeShelf()
        let found = await shelf.reload(reaching: "3", server.page)
        XCTAssertEqual(found?.now.contains("3"), true)
        let gone = await shelf.reload(reaching: "gone", server.page)
        XCTAssertEqual(gone?.isWhole, true)
    }

    func test_withNoConnection_theLastListStays_andSaysSo() async {
        let server = Server([room("a")])
        let shelf = HomeShelf()
        await shelf.reload(reaching: nil, server.page)
        server.fails = true
        let reading = await shelf.reload(reaching: nil, server.page)
        XCTAssertNil(reading)
        XCTAssertEqual(shelf.live.map(\.gameId), ["a"])
        XCTAssertEqual(shelf.list.failure, .offline)
    }

    // MARK: Search

    func test_aSearchFindsARoomByItsNameItsPuzzleAndItsPeople() async {
        let shelf = await shelf([
            room("a", name: "Tuesday evening", title: "Crime Against the Curds"), room("b", name: "Sunday call", people: ["Ada", "Zoë"], played: 2),
        ])
        for (wanted, found) in [("tues", ["a"]), ("CURDS", ["a"]), ("zoe", ["b"]), ("  ", ["a", "b"]), ("nobody", [])] {
            shelf.wanted = wanted
            XCTAssertEqual(shelf.live.map(\.gameId), found, wanted)
        }
    }

    func test_aSearchReadsOnToTheEnd_andAClearedOneStops() async {
        let server = Server((0..<7).map { room("\($0)", played: $0) }, each: 2)
        let shelf = HomeShelf()
        await shelf.reload(reaching: nil, server.page)
        XCTAssertEqual(server.reads, 1)
        await shelf.readOnForSearch(server.page)
        XCTAssertEqual(server.reads, 1, "nothing is looked for")
        shelf.wanted = "6"
        await shelf.readOnForSearch(server.page)
        XCTAssertEqual(server.reads, 4)
        XCTAssertEqual(shelf.live.map(\.gameId), ["6"])
    }

    func test_aSearchThatCannotBeReadOn_stopsAsking() async {
        let server = Server((0..<7).map { room("\($0)", played: $0) }, each: 2)
        let shelf = HomeShelf()
        await shelf.reload(reaching: nil, server.page)
        server.fails = true
        shelf.wanted = "6"
        await shelf.readOnForSearch(server.page)
        XCTAssertEqual(server.reads, 2)
    }

    // MARK: The arrow keys

    func test_theArrowsGoThroughTheListAsItStands() async {
        let shelf = await shelf([room("s", solved: true), room("a", played: 2)])
        let stops = shelf.stops(crews: ["c", "d"])
        XCTAssertEqual(stops, [.puzzles, .crew("c"), .crew("d"), .room("a"), .room("s")])
        XCTAssertEqual(shelf.step(1, from: .crew("d"), crews: ["c", "d"]), .room("a"))
        XCTAssertEqual(shelf.step(-1, from: .room("a"), crews: ["c", "d"]), .crew("d"))
        XCTAssertNil(shelf.step(1, from: .room("s"), crews: ["c", "d"]), "the end of the list")
        XCTAssertNil(shelf.step(-1, from: .puzzles, crews: ["c", "d"]))
    }

    /// Home has just opened: the mark is on the room played last, and the arrows start there.
    func test_theArrowsStartWhereTheMarkIs() async {
        let shelf = await shelf([room("a"), room("b", played: 2)])
        XCTAssertEqual(shelf.step(1, from: .room(nil), crews: []), .room("b"))
    }

    func test_inASearchTheArrowsGoThroughWhatWasFound() async {
        let shelf = await shelf([room("a"), room("b"), room("ab")])
        shelf.wanted = "b"
        XCTAssertEqual(shelf.stops(crews: ["c"]), [.room("b"), .room("ab")])
        XCTAssertEqual(shelf.step(1, from: .room("a"), crews: []), .room("b"), "what is marked was not found")
    }
}
