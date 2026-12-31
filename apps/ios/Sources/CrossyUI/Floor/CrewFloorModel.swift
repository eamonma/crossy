// A crew's floor as it is read (PROTOCOL.md section 12d, "Puzzles laid out"). Every page says where all the
// puzzles lie, and has the colours of fifty. The first is read for the crew's page, which has a way in only
// when there is a floor to go to, and the rest once somebody goes.

import CrossyProtocol
import Foundation
import Observation

@MainActor
@Observable
public final class CrewFloorModel {
    let crewId: String
    /// Every puzzle's place, in the order they were solved. Nil until it is known, and from a server with none.
    private(set) var stones: [CrewStone]?
    /// The first page is wanted: it did not come, or a puzzle has joined the crew or left it since.
    @ObservationIgnored var isStale = false
    /// The puzzles whose page has come, by number.
    private(set) var tiles: [Int: CrewTile] = [:]
    /// Numbers a page should have had. It had one this build cannot read, so there is no asking again.
    @ObservationIgnored private var unread: Set<Int> = []
    @ObservationIgnored private var isFilling = false
    /// Counts the pages asked for, so that one asked for before another is not taken after it.
    @ObservationIgnored private var asked = 0
    @ObservationIgnored private var taken = 0
    @ObservationIgnored private let port: any CrewsPort

    init(crewId: String, port: any CrewsPort) {
        self.crewId = crewId
        self.port = port
    }

    /// There is a floor, with something on it.
    var isThere: Bool { stones?.isEmpty == false }

    /// The first page: what is laid now, and the colours of the last of it.
    func look() async {
        isStale = false
        let page: CrewTiles
        switch await read(before: nil) {
        case .came(let read): page = read
        case .overtaken: return
        case .none:
            isStale = true
            return
        }
        guard let stones = page.stones else {
            (self.stones, tiles) = (nil, [:])
            return
        }
        take(page, stones, before: nil)
    }

    /// The other pages, the last solved first, until every puzzle has its colours or one does not come.
    func fill() async {
        guard !isFilling else { return }
        isFilling = true
        defer { isFilling = false }
        while !Task.isCancelled, let last = missing {
            switch await read(before: last + 1) {
            case .came(let page):
                guard let stones = page.stones else { return }
                take(page, stones, before: last + 1)
            case .overtaken: continue
            case .none: return
            }
        }
    }
    /// The last solved of those with no colours yet.
    private var missing: Int? {
        stones?.last { tiles[$0.number] == nil && !unread.contains($0.number) }?.number
    }

    private enum Page {
        case came(CrewTiles)
        /// One asked for later is here already, and may say another number for each puzzle.
        case overtaken
        case none
    }
    private func read(before: Int?) async -> Page {
        asked += 1
        let mine = asked
        guard case .success(let page) = await port.crewTiles(crewId, before: before) else { return .none }
        guard mine > taken else { return .overtaken }
        taken = mine
        return .came(page)
    }

    private func take(_ page: CrewTiles, _ stones: [CrewStone], before: Int?) {
        let sorted = stones.sorted { $0.number < $1.number }
        if sorted != self.stones {
            forget(sorted)
            self.stones = sorted
        }
        for tile in page.tiles where tiles[tile.number] != tile { tiles[tile.number] = tile }
        for stone in sorted
        where stone.number >= page.nextBefore ?? 0 && stone.number < before ?? .max && tiles[stone.number] == nil {
            unread.insert(stone.number)
        }
    }

    /// A puzzle that joins the crew late, or is taken out, has each one solved after it counted and laid again. So
    /// what was read under a number still holds while its stone lies where it did and is the same puzzle's. From a
    /// server that does not say whose it is, the place alone tells (PROTOCOL.md section 12d).
    private func forget(_ next: [CrewStone]) {
        let was = Dictionary((stones ?? []).map { ($0.number, $0) }, uniquingKeysWith: { $1 })
        let now = Dictionary(next.map { ($0.number, $0) }, uniquingKeysWith: { $1 })
        func holds(_ number: Int, _ game: String?) -> Bool {
            guard let was = was[number], let now = now[number] else { return false }
            return (now.x, now.y, now.cols, now.rows) == (was.x, was.y, was.cols, was.rows)
                && (now.gameId == nil || game == nil || now.gameId == game)
        }
        let held = tiles.filter { holds($0.key, $0.value.face.gameId) }
        if held.count < tiles.count { tiles = held }
        unread = unread.filter { holds($0, was[$0]?.gameId) }
    }
}

/// What of a floor its drawing is made from. As many puzzles as before are not always the same ones.
struct FloorKey: Equatable {
    let stones: [CrewStone]
    /// The games whose colours have come, by number.
    let games: [Int: String]

    @MainActor init(_ floor: CrewFloorModel) {
        stones = floor.stones ?? []
        games = floor.tiles.mapValues(\.face.gameId)
    }
}
