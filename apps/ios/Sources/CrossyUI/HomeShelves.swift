import Foundation

extension RoomCardModel {
    /// The link Copy invite copies, nil where the card offers none. It stands on a live room
    /// you are alone in: a room still waiting for its people, whether or not you have started
    /// typing. Once someone joins, the room has its people and the invite lives in its share
    /// menu; a solved or ended room invites no one (INV-4). Nil too while there is no code to
    /// share (an older server, PROTOCOL.md section 14). Every member holds the code, so the
    /// seat does not matter, and alone you are the host.
    var inviteLink: URL? {
        guard !isTerminal, memberCount == 1 else { return nil }
        return ShareInvite.url(gameId: gameId, code: inviteCode)
    }

    static func instant(_ value: String?) -> Date? {
        guard let value else { return nil }
        return (try? Date(value, strategy: .iso8601.time(includingFractionalSeconds: true)))
            ?? (try? Date(value, strategy: .iso8601))
    }
}

struct HomeShelves {
    let live: [RoomCardModel]
    let recent: [RoomCardModel]
    let archive: [RoomCardModel]
    let ended: [RoomCardModel]

    init(_ rooms: [RoomCardModel], now: Date) {
        let groups = RoomCardModel.shelved(rooms)
        live = groups.live
        ended = groups.ended
        let solved = groups.solved.map { ($0, RoomCardModel.instant($0.completedAt) ?? .distantPast) }
            .sorted { $0.1 > $1.1 }
        let cutoff = now.addingTimeInterval(-7 * 86400)
        recent = solved.prefix(4).prefix { $0.1 >= cutoff }.map { $0.0 }
        archive = solved.dropFirst(recent.count).map { $0.0 }
    }

    /// Every room, from the top of the page to the foot.
    var order: [String] { (live + recent + archive + ended).map(\.gameId) }
}
