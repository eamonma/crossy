// Asking one person about one clue (PROTOCOL.md section 12h). A guest may use every one of these.
import CrossyProtocol
import Foundation

/// A read that names what the caller last had: the answer with the tag to name next time, or that it is as
/// that tag had it.
public enum TaggedRead<Value: Sendable & Equatable>: Sendable, Equatable {
    case value(Value, tag: String?)
    case unchanged
}

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
extension CrossyAPIClient {
    /// `POST /games/{id}/asks`. The answer is `204` whatever becomes of it, and says nothing of the person.
    /// `filled` is whether the clue is filled in on the live board.
    public func ask(
        _ userId: String, about clue: ClueName, filled: Bool? = nil, in gameId: String
    ) async throws {
        try await sendNoContent(
            Endpoint(
                method: "POST", path: ["games", gameId, "asks"],
                body: try encode(AskRequest(userId: userId, clue: clue, filled: filled))))
    }

    /// `POST /games/{id}/asks/visited`: the caller has been on a clue and left it. Whoever asked is told nothing.
    public func visitedAsk(about clue: ClueName, askedAt: String, in gameId: String) async throws {
        try await sendNoContent(
            Endpoint(
                method: "POST", path: ["games", gameId, "asks", "visited"],
                body: try encode(EndAsksRequest(clue: clue, askedAt: askedAt))))
    }

    /// `POST /games/{id}/asks/dismissed`: the caller is done with a clue. Nobody else is told, whoever asked
    /// included.
    public func dismissAsk(about clue: ClueName, askedAt: String, in gameId: String) async throws {
        try await sendNoContent(
            Endpoint(
                method: "POST", path: ["games", gameId, "asks", "dismissed"],
                body: try encode(EndAsksRequest(clue: clue, askedAt: askedAt))))
    }

    /// `GET /games/{id}/asks`: what waits for the caller in one room.
    public func roomAsks(gameId: String) async throws -> RoomAsks {
        try await send(Endpoint(method: "GET", path: ["games", gameId, "asks"]))
    }

    /// `PATCH /games/{id}/asks`: the caller's own switch for one room.
    public func muteAsks(_ muted: Bool, in gameId: String) async throws {
        try await sendNoContent(
            Endpoint(
                method: "PATCH", path: ["games", gameId, "asks"],
                body: try encode(MuteAsksRequest(muted: muted))))
    }

    /// `POST /games/{id}/asks/join`: what pressing a notification or home's card does. `ASK_ENDED` is one
    /// answer for every way it can be too late.
    public func joinByAsk(gameId: String) async throws -> AskJoined {
        try await send(Endpoint(method: "POST", path: ["games", gameId, "asks", "join"]))
    }

    /// `GET /asks`: everything that waits for the caller. `tag` is the last read's.
    public func asks(ifNoneMatch tag: String?) async throws -> TaggedRead<Asks> {
        var endpoint = Endpoint(method: "GET", path: ["asks"])
        if let tag { endpoint.headers["If-None-Match"] = tag }
        let trip = try await exchange(endpoint)
        if trip.http.statusCode == 304 { return .unchanged }
        let (data, status) = try outcome(of: trip)
        do {
            let list = try JSONDecoder().decode(Asks.self, from: data)
            return .value(list, tag: trip.http.value(forHTTPHeaderField: "ETag"))
        } catch {
            throw CrossyAPIError.decodingFailed(status: status, underlying: error)
        }
    }
}
