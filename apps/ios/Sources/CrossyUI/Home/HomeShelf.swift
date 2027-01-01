// The list at the left of a wide home, without its looks: the reader's rooms as far down as they have been read, the
// search, which room is at the table beside it, and where the arrow keys go. What is chosen is Whereabouts' to say.

import Foundation
import Observation

@MainActor
@Observable
final class HomeShelf {
    typealias Read = (_ before: String?) async -> Result<RoomsPage, ArrivalFailure>

    let list = PagedList<RoomCardModel>()
    /// What the reader is searching for.
    var wanted = ""

    var isSearching: Bool { !wanted.trimmingCharacters(in: .whitespaces).isEmpty }

    // MARK: The rows

    /// Sorted when the rows are read and not when they are drawn: a search draws them again at every letter.
    private var shelves = HomeShelves([], now: .now)
    private var playedLast: RoomCardModel?

    private func sort() {
        shelves = HomeShelves(list.rows, now: .now)
        playedLast = RoomCardModel.orderedByActivity(list.rows).first
    }

    var live: [RoomCardModel] { found(shelves.live) }
    /// The last one solved first.
    var solved: [RoomCardModel] { found(shelves.recent + shelves.archive) }
    var ended: [RoomCardModel] { found(shelves.ended) }

    private func found(_ rooms: [RoomCardModel]) -> [RoomCardModel] {
        guard isSearching else { return rooms }
        let wanted = wanted.trimmingCharacters(in: .whitespaces)
        return rooms.filter { room in
            ([room.headline, room.puzzleTitle ?? ""] + room.members.map(\.name)).contains {
                $0.localizedStandardContains(wanted)
            }
        }
    }

    /// The room at the table beside the list: the chosen one, or the one played last where none is chosen or the list
    /// does not have it.
    func atTable(_ chosen: String?) -> RoomCardModel? {
        list.rows.first { $0.gameId == chosen } ?? playedLast
    }

    // MARK: Reading

    /// Read the rooms again, and on to the chosen one, so that it is either there or gone. Nil when they could not be
    /// read.
    @discardableResult
    func reload(reaching chosen: String?, _ read: Read) async -> RoomsReading? {
        let was = shelves.order
        guard await list.reload(reaching: chosen, { await Self.page(read, $0) }) else { return nil }
        sort()
        return RoomsReading(was: was, now: shelves.order, isWhole: list.nextBefore == nil)
    }

    func loadMore(_ read: Read) async {
        await list.loadMore { await Self.page(read, $0) }
        sort()
    }

    /// A search is of every room, so while there is one the rest of them are read. Stops where the next page does not
    /// come.
    func readOnForSearch(_ read: Read) async {
        while isSearching, !Task.isCancelled, let cursor = list.nextBefore {
            await loadMore(read)
            if list.nextBefore == cursor { return }
        }
    }

    private static func page(
        _ read: Read, _ before: String?
    ) async -> Result<PagedList<RoomCardModel>.Page, ArrivalFailure> {
        await read(before).map { .init(rows: RoomCardModel.orderedByActivity($0.rooms), nextBefore: $0.nextBefore) }
    }

    // MARK: The arrow keys

    /// Everything in the list that can be chosen, from the top.
    func stops(crews: [String]) -> [Whereabouts.Choice] {
        let rooms = (live + solved + ended).map { Whereabouts.Choice.room($0.gameId) }
        return isSearching ? rooms : [.puzzles] + crews.map { .crew($0) } + rooms
    }

    /// What an arrow leads to from what is marked, or nil at either end.
    func step(_ by: Int, from choice: Whereabouts.Choice, crews: [String]) -> Whereabouts.Choice? {
        let stops = stops(crews: crews)
        guard let at = stops.firstIndex(of: marked(choice)) else { return stops.first }
        return stops.indices.contains(at + by) ? stops[at + by] : nil
    }

    /// The row with the mark: a choice of no room in particular is the room at the table.
    func marked(_ choice: Whereabouts.Choice) -> Whereabouts.Choice {
        if case .room(let gameId) = choice { return .room(atTable(gameId)?.gameId) }
        return choice
    }
}
