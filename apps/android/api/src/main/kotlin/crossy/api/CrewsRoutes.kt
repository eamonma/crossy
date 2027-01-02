// The crews and invitations routes (PROTOCOL.md section 12d). Every one is a full account's but the
// link's view, which is asked as nobody. Twin of apps/ios CrewsRoutes.swift.

package crossy.api

import crossy.api.CrossyApiClient.Endpoint
import crossy.protocol.AddPeopleRequest
import crossy.protocol.Crew
import crossy.protocol.CrewAndPuzzle
import crossy.protocol.CrewAnswer
import crossy.protocol.CrewGames
import crossy.protocol.CrewLink
import crossy.protocol.CrewLinkAnswer
import crossy.protocol.CrewLinkView
import crossy.protocol.CrewList
import crossy.protocol.CrewMeRequest
import crossy.protocol.CrewPage
import crossy.protocol.CrewTiles
import crossy.protocol.CrewToken
import crossy.protocol.InvitationMark
import crossy.protocol.Invitations
import crossy.protocol.JoinCrewRequest
import crossy.protocol.JoinedCrew
import crossy.protocol.JoinedGame
import crossy.protocol.JoinedInvitation
import crossy.protocol.JoinedSlop
import crossy.protocol.MakeCrewRequest
import crossy.protocol.MarkInvitationRequest
import crossy.protocol.NameCrewRequest

/** `GET /invitations`: the list with the tag to name next time, or that it is as that tag had it. */
public sealed interface InvitationsRead {
    public data class Listed(val list: Invitations, val tag: String?) : InvitationsRead
    public data object Unchanged : InvitationsRead
}

// MARK: - Reading

/** `GET /crews`: the caller's crews, most recently played first. */
public suspend fun CrossyApiClient.crews(): List<Crew> = send(Endpoint("GET", listOf("crews")), CrewList).crews

/** `GET /crews/{id}`: the crew's page, its link and its ten latest solved puzzles. */
public suspend fun CrossyApiClient.crew(crewId: String): CrewPage =
    send(Endpoint("GET", listOf("crews", crewId), secret = true), CrewPage)

/** `GET /crews/{id}/games`: ten more. [before] is the last page's `nextBefore`. */
public suspend fun CrossyApiClient.crewGames(crewId: String, before: String): CrewGames =
    send(Endpoint("GET", listOf("crews", crewId, "games"), query = pageQuery(null, before)), CrewGames)

/** `GET /crews/{id}/tiles`: the crew's solved puzzles where they lie, fifty at a time, the last solved first. [before]
 *  is the number the last page ended at, null for the first. */
public suspend fun CrossyApiClient.crewTiles(crewId: String, before: Int?): CrewTiles =
    send(Endpoint("GET", listOf("crews", crewId, "tiles"), query = pageQuery(null, before?.toString())), CrewTiles)

/** `GET /crews/link/{token}`: who a link is from, for anyone who holds it. It asks as nobody: the answer
 *  is the same for everyone, and someone signed out has no token to send. */
public suspend fun CrossyApiClient.crewLinkView(token: CrewToken): CrewLinkView =
    send(Endpoint("GET", listOf("crews", "link", token.value), signedIn = false, secret = true), CrewLinkView)

// MARK: - Changing a crew

/** `POST /crews`. Answers the crew these people already are, when there is one. `CREW_KEPT` carries the
 *  crew somebody has asked the caller into at this finish. */
public suspend fun CrossyApiClient.makeCrew(body: MakeCrewRequest): CrewAndPuzzle =
    send(Endpoint("POST", listOf("crews"), body = encode(MakeCrewRequest.serializer(), body)), CrewAndPuzzle)

/** `POST /crews/{id}/people`: ask people from a finished room into the crew, and with nobody named add its puzzle
 *  alone. */
public suspend fun CrossyApiClient.addPeople(crewId: String, body: AddPeopleRequest): CrewAndPuzzle =
    send(Endpoint("POST", listOf("crews", crewId, "people"), body = encode(AddPeopleRequest.serializer(), body)), CrewAndPuzzle)

/** `PATCH /crews/{id}`. Null takes the name off. */
public suspend fun CrossyApiClient.nameCrew(crewId: String, name: String?): Crew =
    send(Endpoint("PATCH", listOf("crews", crewId), body = encode(NameCrewRequest.serializer(), NameCrewRequest(name))), CrewAnswer).crew

/** `PATCH /crews/{id}/me`: the caller's own switch, or that home has said something. */
public suspend fun CrossyApiClient.updateCrewMe(crewId: String, body: CrewMeRequest) {
    sendNoContent(Endpoint("PATCH", listOf("crews", crewId, "me"), body = encode(CrewMeRequest.serializer(), body)))
}

/** `DELETE /crews/{id}/me`: leave. The same again when already out. */
public suspend fun CrossyApiClient.leaveCrew(crewId: String) {
    sendNoContent(Endpoint("DELETE", listOf("crews", crewId, "me")))
}

/** `DELETE /crews/{id}/people/{userId}`: remove a person, or take a question back. */
public suspend fun CrossyApiClient.removePerson(crewId: String, userId: String) {
    sendNoContent(Endpoint("DELETE", listOf("crews", crewId, "people", userId)))
}

/** `DELETE /crews/{id}/games/{gameId}`: take a puzzle out of the crew. The same again when it is not in it. */
public suspend fun CrossyApiClient.removePuzzle(crewId: String, gameId: String) {
    sendNoContent(Endpoint("DELETE", listOf("crews", crewId, "games", gameId)))
}

/** `POST /crews/{id}/games/{gameId}/invite`: invite the crew to a puzzle that is being solved. `GAME_ENDED` says `how`. */
public suspend fun CrossyApiClient.inviteCrew(crewId: String, gameId: String): CrewAndPuzzle =
    send(Endpoint("POST", listOf("crews", crewId, "games", gameId, "invite")), CrewAndPuzzle)

/** `POST /crews/{id}/link`: a new link. The old one stops at once. */
public suspend fun CrossyApiClient.newCrewLink(crewId: String): CrewLink =
    send(Endpoint("POST", listOf("crews", crewId, "link"), secret = true), CrewLinkAnswer).link

// MARK: - Coming in

/** `POST /crews/join`: into the crew by its link. Answers the crew's id, also when already in. */
public suspend fun CrossyApiClient.joinCrew(token: CrewToken): String =
    send(
        Endpoint(
            "POST", listOf("crews", "join"),
            body = encode(JoinCrewRequest.serializer(), JoinCrewRequest(token)), secret = true,
        ),
        JoinedCrew,
    ).crewId

/** `POST /crews/{id}/games/{gameId}/join`: into the crew's puzzle with no invitation. `GAME_ENDED` says
 *  `how`. */
public suspend fun CrossyApiClient.joinCrewPuzzle(crewId: String, gameId: String): JoinedGame =
    send(Endpoint("POST", listOf("crews", crewId, "games", gameId, "join")), JoinedGame)

/** `POST /crews/{id}/slop/{waitingRoomId}/join`: into the crew's puzzle being made with no invitation, or
 *  into the game the puzzle has become. `SLOP_OVER` and `GAME_ENDED` say `how`. */
public suspend fun CrossyApiClient.joinCrewSlop(crewId: String, waitingRoomId: String): JoinedSlop =
    send(Endpoint("POST", listOf("crews", crewId, "slop", waitingRoomId, "join")), JoinedSlop)

// MARK: - Invitations

/** `GET /invitations`. [ifNoneMatch] is the last answer's tag, whole, and null for the first ask. When to
 *  ask is `crossy.crews.InvitationTiming`. The list can hold what somebody typed for Slop, so a failure
 *  does not quote it. */
public suspend fun CrossyApiClient.invitations(ifNoneMatch: String?): InvitationsRead {
    val endpoint = Endpoint("GET", listOf("invitations"), headers = unless(ifNoneMatch), secret = true)
    val (list, tag) = sendIfChanged(endpoint, Invitations) ?: return InvitationsRead.Unchanged
    return InvitationsRead.Listed(list, tag)
}

/** `POST /invitations/{id}/join`: a seat in the puzzle's room, a place in the waiting room while the
 *  puzzle is being made, or a chair in the crew. `INVITATION_ENDED` says `how`. */
public suspend fun CrossyApiClient.joinInvitation(invitationId: String): JoinedInvitation =
    send(Endpoint("POST", listOf("invitations", invitationId, "join")), JoinedInvitation)

/** `PATCH /invitations/{id}`. */
public suspend fun CrossyApiClient.markInvitation(invitationId: String, mark: InvitationMark) {
    val body = encode(MarkInvitationRequest.serializer(), MarkInvitationRequest(mark))
    sendNoContent(Endpoint("PATCH", listOf("invitations", invitationId), body = body))
}
