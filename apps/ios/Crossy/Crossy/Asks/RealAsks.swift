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

    func ask(_ userId: String, about clue: ClueName) async -> Result<Void, ArrivalFailure> {
        do {
            return .success(try await api.ask(userId, about: clue, in: gameId))
        } catch {
            return .failure(ArrivalFailure(digesting: error))
        }
    }

    func mute(_ muted: Bool) async -> Bool { (try? await api.muteAsks(muted, in: gameId)) != nil }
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
}

/// The offline walk: nobody has asked anything, and whoever is asked is asked.
struct FixtureAsks: AskHomePort, AskPort {
    func waiting() async -> RoomAsks? { RoomAsks(muted: false, asks: []) }

    func ask(_ userId: String, about clue: ClueName) async -> Result<Void, ArrivalFailure> {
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
