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
    /// Every puzzle's place, in the order they were laid. Nil until it is known, and from a server with none.
    private(set) var stones: [CrewStone]?
    /// The server has answered, if only to say that it has no floor.
    @ObservationIgnored private(set) var isTold = false
    /// The puzzles whose page has come, by number.
    private(set) var tiles: [Int: CrewTile] = [:]
    /// Numbers a page should have had. It had one this build cannot read, so there is no asking again.
    @ObservationIgnored private var unread: Set<Int> = []
    @ObservationIgnored private var isFilling = false
    @ObservationIgnored private let port: any CrewsPort

    init(crewId: String, port: any CrewsPort) {
        self.crewId = crewId
        self.port = port
    }

    /// There is a floor, with something on it.
    var isThere: Bool { stones?.isEmpty == false }

    /// The first page: what is laid now, and the colours of the last of it.
    func look() async {
        guard case .success(let page) = await port.crewTiles(crewId, before: nil) else { return }
        isTold = true
        guard let stones = page.stones else {
            (self.stones, tiles) = (nil, [:])
            return
        }
        take(page, stones, before: nil)
    }

    /// The other pages, the last laid first, until every puzzle has its colours or one does not come.
    func fill() async {
        guard !isFilling else { return }
        isFilling = true
        defer { isFilling = false }
        while !Task.isCancelled, let last = missing {
            guard case .success(let page) = await port.crewTiles(crewId, before: last + 1), let stones = page.stones
            else { return }
            take(page, stones, before: last + 1)
        }
    }
    /// The last laid of those with no colours yet.
    private var missing: Int? {
        stones?.last { tiles[$0.number] == nil && !unread.contains($0.number) }?.number
    }

    private func take(_ page: CrewTiles, _ stones: [CrewStone], before: Int?) {
        let sorted = stones.sorted { $0.number < $1.number }
        if sorted != self.stones { self.stones = sorted }
        for tile in page.tiles where tiles[tile.number] != tile { tiles[tile.number] = tile }
        for stone in sorted
        where stone.number >= page.nextBefore ?? 0 && stone.number < before ?? .max && tiles[stone.number] == nil {
            unread.insert(stone.number)
        }
    }
}
