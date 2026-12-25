// The waiting rooms this phone has been in, so that coming back leads into one (the twin of
// apps/web/src/slop/lately.ts). The server has no route that says what a person has running, so a room that was
// opened somewhere else is found when they ask (`SLOP_RUNNING`).
//
// What is kept is ids and the link's own token, for one account, and never a word, a title or a pattern.

import CrossyProtocol
import Foundation

struct SlopLatelyRoom: Equatable, Codable {
    let roomId: String
    let token: String
    /// This person asked.
    let mine: Bool
}

@MainActor
final class SlopLately {
    private struct Kept: Codable {
        var you: String
        var rooms: [SlopLatelyRoom]
    }
    static let key = "slop.lately"
    /// Newest first. Someone waits in one room, or in a friend's while their own is being made.
    private static let most = 4
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) { self.defaults = defaults }

    func rooms(of you: String) -> [SlopLatelyRoom] {
        guard let data = defaults.data(forKey: Self.key), let kept = try? JSONDecoder().decode(Kept.self, from: data),
            kept.you == you
        else { return [] }
        return kept.rooms.filter { SlopToken($0.token) != nil }
    }
    func remember(_ room: SlopLatelyRoom, for you: String) {
        keep([room] + rooms(of: you).filter { $0.roomId != room.roomId }, for: you)
    }
    func forget(_ roomId: String, for you: String) {
        keep(rooms(of: you).filter { $0.roomId != roomId }, for: you)
    }
    /// Somebody signed out.
    func clear() { defaults.removeObject(forKey: Self.key) }

    private func keep(_ rooms: [SlopLatelyRoom], for you: String) {
        guard !rooms.isEmpty else { return clear() }
        defaults.set(try? JSONEncoder().encode(Kept(you: you, rooms: Array(rooms.prefix(Self.most)))), forKey: Self.key)
    }
}
