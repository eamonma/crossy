// The crews and invitations routes (PROTOCOL.md section 12d). Every one is a full account's but the
// link's view, which is asked as nobody.
import CrossyProtocol
import Foundation

/// `GET /invitations`: the list with the tag to name next time, or that it is as that tag had it.
public enum InvitationsRead: Sendable, Equatable {
    case list(Invitations, tag: String?)
    case unchanged
}

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
extension CrossyAPIClient {
    // MARK: - Reading

    /// `GET /crews`: the caller's crews, most recently played first.
    public func crews() async throws -> [Crew] {
        let list: CrewList = try await send(Endpoint(method: "GET", path: ["crews"]))
        return list.crews
    }

    /// `GET /crews/{id}`: the crew's page, its link and its ten latest solved puzzles.
    public func crew(_ crewId: String) async throws -> CrewPage {
        try await send(Endpoint(method: "GET", path: ["crews", crewId]))
    }

    /// `GET /crews/{id}/games`: ten more. `before` is the last page's `nextBefore`.
    public func crewGames(_ crewId: String, before: String) async throws -> CrewGames {
        try await send(
            Endpoint(
                method: "GET", path: ["crews", crewId, "games"], query: pageQuery(nil, before)))
    }

    /// `GET /crews/{id}/tiles`: the crew's solved puzzles where they lie, fifty at a time, the last solved first.
    /// `before` is the number the last page ended at, nil for the first.
    public func crewTiles(_ crewId: String, before: Int?) async throws -> CrewTiles {
        try await send(
            Endpoint(
                method: "GET", path: ["crews", crewId, "tiles"], query: pageQuery(nil, before.map(String.init))))
    }

    /// `GET /crews/link/{token}`: who a link is from, for anyone who holds it. It asks as nobody:
    /// the answer is the same for everyone, and someone signed out has no token to send.
    public func crewLinkView(_ token: CrewToken) async throws -> CrewLinkView {
        try await send(
            Endpoint(
                method: "GET", path: ["crews", "link", token.value], signedIn: false,
                secretAddress: true))
    }

    // MARK: - Changing a crew

    /// `POST /crews`. Answers the crew these people already are, when there is one.
    /// `CREW_KEPT` carries the crew somebody has asked the caller into at this finish.
    public func makeCrew(_ body: MakeCrewRequest) async throws -> CrewAndPuzzle {
        try await send(Endpoint(method: "POST", path: ["crews"], body: try encode(body)))
    }

    /// `POST /crews/{id}/people`: ask people from a finished room into the crew, and with nobody named add its
    /// puzzle alone.
    public func addPeople(to crewId: String, _ body: AddPeopleRequest) async throws -> CrewAndPuzzle {
        try await send(Endpoint(method: "POST", path: ["crews", crewId, "people"], body: try encode(body)))
    }

    /// `POST /crews/{id}/games/{gameId}/invite`: invite the crew to a puzzle that is being solved. `puzzleIn` says
    /// which crew has the puzzle now, which can be another's press.
    public func inviteCrew(_ crewId: String, to gameId: String) async throws -> CrewAndPuzzle {
        try await send(Endpoint(method: "POST", path: ["crews", crewId, "games", gameId, "invite"]))
    }

    /// `PATCH /crews/{id}`. Nil takes the name off.
    public func nameCrew(_ crewId: String, _ name: String?) async throws -> Crew {
        let answer: CrewAnswer = try await send(
            Endpoint(method: "PATCH", path: ["crews", crewId], body: try encode(NameCrewRequest(name: name))))
        return answer.crew
    }

    /// `DELETE /crews/{id}/games/{gameId}`: take a puzzle out of the crew. The same again when it is not in it.
    public func removePuzzle(_ gameId: String, from crewId: String) async throws {
        try await sendNoContent(Endpoint(method: "DELETE", path: ["crews", crewId, "games", gameId]))
    }

    /// `PATCH /crews/{id}/me`: the caller's own switch, or that home has said something.
    public func updateCrewMe(_ crewId: String, _ body: CrewMeRequest) async throws {
        try await sendNoContent(
            Endpoint(method: "PATCH", path: ["crews", crewId, "me"], body: try encode(body)))
    }

    /// `DELETE /crews/{id}/me`: leave. The same again when already out.
    public func leaveCrew(_ crewId: String) async throws {
        try await sendNoContent(Endpoint(method: "DELETE", path: ["crews", crewId, "me"]))
    }

    /// `DELETE /crews/{id}/people/{userId}`: remove a person, or take a question back.
    public func removePerson(_ userId: String, from crewId: String) async throws {
        try await sendNoContent(
            Endpoint(method: "DELETE", path: ["crews", crewId, "people", userId]))
    }

    /// `POST /crews/{id}/link`: a new link. The old one stops at once.
    public func newCrewLink(_ crewId: String) async throws -> CrewLink {
        let answer: CrewLinkAnswer = try await send(
            Endpoint(method: "POST", path: ["crews", crewId, "link"]))
        return answer.link
    }

    // MARK: - Coming in

    /// `POST /crews/join`: into the crew by its link. Answers the crew's id, also when already in.
    public func joinCrew(token: CrewToken) async throws -> String {
        let joined: JoinedCrew = try await send(
            Endpoint(
                method: "POST", path: ["crews", "join"],
                body: try encode(JoinCrewRequest(token: token))))
        return joined.crewId
    }

    /// `POST /crews/{id}/games/{gameId}/join`: into the crew's puzzle with no invitation.
    /// `GAME_ENDED` says `how`.
    public func joinCrewPuzzle(_ gameId: String, of crewId: String) async throws -> JoinedGame {
        try await send(
            Endpoint(method: "POST", path: ["crews", crewId, "games", gameId, "join"]))
    }

    /// `POST /crews/{id}/slop/{waitingRoomId}/join`: into the crew's puzzle being made with no invitation, or
    /// into the game the puzzle has become. `SLOP_OVER` and `GAME_ENDED` say `how`.
    public func joinCrewSlop(_ waitingRoomId: String, of crewId: String) async throws -> JoinedSlop {
        try await send(
            Endpoint(method: "POST", path: ["crews", crewId, "slop", waitingRoomId, "join"]))
    }

    // MARK: - Invitations

    /// `GET /invitations`. `tag` is the last answer's, whole, and nil for the first ask. When to
    /// ask is CrossyCrews `InvitationTiming`.
    public func invitations(ifNoneMatch tag: String?) async throws -> InvitationsRead {
        var endpoint = Endpoint(method: "GET", path: ["invitations"])
        if let tag { endpoint.headers["If-None-Match"] = tag }
        let trip = try await exchange(endpoint)
        if trip.http.statusCode == 304 { return .unchanged }
        let (data, status) = try outcome(of: trip)
        do {
            let list = try JSONDecoder().decode(Invitations.self, from: data)
            return .list(list, tag: trip.http.value(forHTTPHeaderField: "ETag"))
        } catch {
            throw CrossyAPIError.decodingFailed(status: status, underlying: error)
        }
    }

    /// `POST /invitations/{id}/join`: a seat in the puzzle's room, a place in the
    /// waiting room while the puzzle is being made, or a chair in the crew.
    /// `INVITATION_ENDED` says `how`.
    public func joinInvitation(_ invitationId: String) async throws -> JoinedInvitation {
        try await send(Endpoint(method: "POST", path: ["invitations", invitationId, "join"]))
    }

    /// `PATCH /invitations/{id}`.
    public func markInvitation(
        _ invitationId: String, _ mark: MarkInvitationRequest.Mark
    ) async throws {
        try await sendNoContent(
            Endpoint(
                method: "PATCH", path: ["invitations", invitationId],
                body: try encode(MarkInvitationRequest(mark: mark))))
    }
}
