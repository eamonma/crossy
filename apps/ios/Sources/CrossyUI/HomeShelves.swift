import Foundation

extension RoomCardModel {
    var canCopyInvite: Bool {
        !isTerminal && memberCount == 1 && lastActivityAt == nil && inviteCode?.isEmpty == false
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
}
