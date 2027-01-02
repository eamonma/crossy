// Asking one person about one clue (PROTOCOL.md section 12h). A guest may use every one of these. Twin of
// apps/ios AskRoutes.swift.

package crossy.api

import crossy.api.CrossyApiClient.Endpoint
import crossy.protocol.AskJoined
import crossy.protocol.AskRequest
import crossy.protocol.Asks
import crossy.protocol.ClueName
import crossy.protocol.MuteAsksRequest
import crossy.protocol.RoomAsks
import crossy.protocol.EndAsksRequest

/** `GET /asks`: the answer with the tag to name next time, or that it is as that tag had it. */
public sealed interface AsksRead {
    public data class Listed(val asks: Asks, val tag: String?) : AsksRead
    public data object Unchanged : AsksRead
}

/** `POST /games/{id}/asks`. The answer is `204` whatever becomes of it, and says nothing of the person. [filled]
 *  is whether the clue is filled in on the live board. */
public suspend fun CrossyApiClient.ask(userId: String, clue: ClueName, filled: Boolean?, gameId: String) {
    val body = encode(AskRequest.serializer(), AskRequest(userId, clue, filled))
    sendNoContent(Endpoint("POST", listOf("games", gameId, "asks"), body = body))
}

/** `POST /games/{id}/asks/visited`: the caller has been on a clue and left it. Whoever asked is told nothing. */
public suspend fun CrossyApiClient.visitedAsk(clue: ClueName, askedAt: String, gameId: String) {
    val body = encode(EndAsksRequest.serializer(), EndAsksRequest(clue, askedAt))
    sendNoContent(Endpoint("POST", listOf("games", gameId, "asks", "visited"), body = body))
}

/** `POST /games/{id}/asks/dismissed`: the caller is done with a clue, answered or not. Whoever asked is told nothing. */
public suspend fun CrossyApiClient.dismissAsk(clue: ClueName, askedAt: String, gameId: String) {
    val body = encode(EndAsksRequest.serializer(), EndAsksRequest(clue, askedAt))
    sendNoContent(Endpoint("POST", listOf("games", gameId, "asks", "dismissed"), body = body))
}

/** `GET /games/{id}/asks`: what waits for the caller in one room. */
public suspend fun CrossyApiClient.roomAsks(gameId: String): RoomAsks =
    send(Endpoint("GET", listOf("games", gameId, "asks")), RoomAsks)

/** `PATCH /games/{id}/asks`: the caller's own switch for one room. */
public suspend fun CrossyApiClient.muteAsks(muted: Boolean, gameId: String) {
    val body = encode(MuteAsksRequest.serializer(), MuteAsksRequest.of(muted))
    sendNoContent(Endpoint("PATCH", listOf("games", gameId, "asks"), body = body))
}

/** `POST /games/{id}/asks/join`: what pressing a notification or home's card does. `ASK_ENDED` is one answer for
 *  every way it can be too late. */
public suspend fun CrossyApiClient.joinByAsk(gameId: String): AskJoined =
    send(Endpoint("POST", listOf("games", gameId, "asks", "join")), AskJoined)

/** `GET /asks`: everything that waits for the caller. [ifNoneMatch] is the last read's tag. */
public suspend fun CrossyApiClient.asks(ifNoneMatch: String?): AsksRead {
    val (asks, tag) = sendIfChanged(Endpoint("GET", listOf("asks"), headers = unless(ifNoneMatch)), Asks) ?: return AsksRead.Unchanged
    return AsksRead.Listed(asks, tag)
}
