//
//  RealAsks.swift
//  Crossy
//
//  Asking about a clue over the section 12h routes: mapping and error digestion only, as RealCrews is. The
//  client owns the wire, CrossyUI what is drawn and said.
//

import CrossyAPI
import CrossyProtocol
import CrossyUI
import Foundation

/// One room's routes.
struct RealRoomAsks: AskPort {
    let api: CrossyAPIClient
    let gameId: String

    func waiting() async -> RoomAsks? { try? await api.roomAsks(gameId: gameId) }

    func ask(_ userId: String, about clue: ClueName, filled: Bool?) async -> Result<Void, ArrivalFailure> {
        do {
            return .success(try await api.ask(userId, about: clue, filled: filled, in: gameId))
        } catch {
            return .failure(ArrivalFailure(digesting: error))
        }
    }

    /// The room may be closing and the app going with it, so the system is asked for the time to send this.
    @MainActor func visited(_ clue: ClueName, askedAt: String) async -> Bool {
        let done = BackgroundTime.ask(for: "ask-visited")
        let isSent = (try? await api.visitedAsk(about: clue, askedAt: askedAt, in: gameId)) != nil
        done()
        return isSent
    }

    /// The same: it is often sent because the room or the app is going.
    @MainActor func dismissed(_ clue: ClueName, askedAt: String) async -> Bool {
        await api.dismissed(clue, askedAt: askedAt, in: gameId)
    }

    func mute(_ muted: Bool) async -> Bool { (try? await api.muteAsks(muted, in: gameId)) != nil }
}

extension CrossyAPIClient {
    @MainActor fileprivate func dismissed(_ clue: ClueName, askedAt: String, in gameId: String) async -> Bool {
        let done = BackgroundTime.ask(for: "ask-dismissed")
        let isSent = (try? await dismissAsk(about: clue, askedAt: askedAt, in: gameId)) != nil
        done()
        return isSent
    }
}

/// Home's.
struct RealAsks: AskHomePort {
    let api: CrossyAPIClient

    func asks(tag: String?) async -> AsksAnswer? {
        switch try? await api.asks(ifNoneMatch: tag) {
        case .value(let asks, let tag): return .asks(asks, tag: tag)
        case .unchanged: return .unchanged
        case nil: return nil
        }
    }

    func join(_ gameId: String) async -> Result<Void, ArrivalFailure> {
        do {
            _ = try await api.joinByAsk(gameId: gameId)
            return .success(())
        } catch {
            return .failure(ArrivalFailure(digesting: error))
        }
    }

    func mute(_ muted: Bool, in gameId: String) async -> Bool {
        (try? await api.muteAsks(muted, in: gameId)) != nil
    }

    @MainActor func dismissed(_ clue: ClueName, askedAt: String, in gameId: String) async -> Bool {
        await api.dismissed(clue, askedAt: askedAt, in: gameId)
    }
}

/// The offline walk: nobody has asked anything, and whoever is asked is asked.
struct FixtureAsks: AskHomePort, AskPort {
    func waiting() async -> RoomAsks? { RoomAsks(muted: false, asks: []) }

    func visited(_ clue: ClueName, askedAt: String) async -> Bool { true }
    func dismissed(_ clue: ClueName, askedAt: String) async -> Bool { true }
    func dismissed(_ clue: ClueName, askedAt: String, in gameId: String) async -> Bool { true }

    func ask(_ userId: String, about clue: ClueName, filled: Bool?) async -> Result<Void, ArrivalFailure> {
        try? await Task.sleep(for: .milliseconds(250))
        return .success(())
    }

    func mute(_ muted: Bool) async -> Bool { true }
    func asks(tag: String?) async -> AsksAnswer? { .asks(Asks(rooms: []), tag: nil) }
    func join(_ gameId: String) async -> Result<Void, ArrivalFailure> { .success(()) }
    func mute(_ muted: Bool, in gameId: String) async -> Bool { true }
}

/// The room on the screen, for a notification: which one it is, and who to tell of a clue in it.
@MainActor
final class OpenRoom {
    private(set) var gameId: String?
    private(set) weak var asks: AskRoomModel?

    func opened(_ gameId: String, _ asks: AskRoomModel) { (self.gameId, self.asks) = (gameId, asks) }

    /// The room that leaves may already have another in its place.
    func left(_ asks: AskRoomModel) {
        if self.asks === asks || self.asks == nil { (gameId, self.asks) = (nil, nil) }
    }
}
