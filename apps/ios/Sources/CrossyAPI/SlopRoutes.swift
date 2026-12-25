// The Slop routes (PROTOCOL.md section 12e). Asking needs a full account with the feature; a waiting room
// needs only that the caller is in it; the link's view is asked as nobody. The gallery's routes come with the
// gallery.
import CrossyProtocol
import Foundation

/// `GET /slop/rooms/{id}`: the waiting room with the tag to name next time, or that it is as that tag had it.
public enum SlopWaitRead: Sendable, Equatable {
    case wait(SlopWait, tag: String?)
    case unchanged
}

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
extension CrossyAPIClient {
    /// `GET /slop/asking`: whether this person can ask now, and how many more they can ask for.
    public func slopAsking() async throws -> SlopAsking {
        try await send(Endpoint(method: "GET", path: ["slop", "asking"]))
    }

    /// `POST /slop/rooms`: a waiting room with the ask in it. `SLOP_RUNNING` says where the one they have
    /// running is.
    public func askSlop(_ body: AskSlopRequest) async throws -> SlopWait {
        try await send(Endpoint(method: "POST", path: ["slop", "rooms"], body: try encode(body)))
    }

    /// `POST /slop/rooms/{id}/asks`: another try in the same waiting room.
    public func askSlop(_ body: AskSlopRequest, in roomId: String) async throws -> SlopWait {
        try await send(
            Endpoint(method: "POST", path: ["slop", "rooms", roomId, "asks"], body: try encode(body)))
    }

    /// `GET /slop/rooms/{id}`. `tag` is the last answer's, whole, and nil for the first ask.
    public func slopWait(_ roomId: String, ifNoneMatch tag: String?) async throws -> SlopWaitRead {
        var endpoint = Endpoint(method: "GET", path: ["slop", "rooms", roomId])
        if let tag { endpoint.headers["If-None-Match"] = tag }
        let trip = try await exchange(endpoint)
        if trip.http.statusCode == 304 { return .unchanged }
        let (data, status) = try outcome(of: trip)
        do {
            let wait = try JSONDecoder().decode(SlopWait.self, from: data)
            return .wait(wait, tag: trip.http.value(forHTTPHeaderField: "ETag"))
        } catch {
            throw CrossyAPIError.decodingFailed(status: status, underlying: error)
        }
    }

    /// `PATCH /slop/rooms/{id}/me`: the square to start on. Nil takes it back.
    public func startSlop(at start: Int?, in roomId: String) async throws {
        try await sendNoContent(
            Endpoint(
                method: "PATCH", path: ["slop", "rooms", roomId, "me"],
                body: try encode(SlopStartRequest(start: start))))
    }

    /// `DELETE /slop/rooms/{id}/ask`: stop the ask that is running. When the puzzle was first, the answer has
    /// its game.
    public func stopSlop(in roomId: String) async throws -> SlopWait {
        try await send(Endpoint(method: "DELETE", path: ["slop", "rooms", roomId, "ask"]))
    }

    /// `PATCH /slop/asks/{id}`: keep the words from the friends in the room, or show them.
    public func keepSlopWords(_ wordsPrivate: Bool, of askId: String) async throws {
        try await sendNoContent(
            Endpoint(
                method: "PATCH", path: ["slop", "asks", askId],
                body: try encode(SlopKeepWordsRequest(wordsPrivate: wordsPrivate))))
    }

    /// `GET /slop/link/{token}`: what a stranger who holds the link may read. It asks as nobody.
    public func slopLinkView(_ token: SlopToken) async throws -> SlopLinkView {
        try await send(
            Endpoint(method: "GET", path: ["slop", "link", token.value], signedIn: false, secretAddress: true))
    }

    /// `POST /slop/link/{token}/join`: into the waiting room, or the game it became. `SLOP_OVER` says `how`.
    public func joinSlop(_ token: SlopToken) async throws -> JoinedSlop {
        try await send(
            Endpoint(method: "POST", path: ["slop", "link", token.value, "join"], secretAddress: true))
    }
}
