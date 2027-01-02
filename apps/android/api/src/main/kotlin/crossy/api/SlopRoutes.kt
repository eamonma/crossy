// The Slop routes (PROTOCOL.md section 12e). Asking needs a full account with the feature; a waiting room
// needs only that the caller is in it; the link's view is asked as nobody. Every answer with a waiting room in
// it can hold words that are private, so no failure quotes one (INV-S11). Twin of apps/ios SlopRoutes.swift.

package crossy.api

import crossy.api.CrossyApiClient.Endpoint
import crossy.protocol.AskSlopRequest
import crossy.protocol.JoinedSlop
import crossy.protocol.SlopAsking
import crossy.protocol.SlopKeepWordsRequest
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopStartRequest
import crossy.protocol.SlopToken
import crossy.protocol.SlopWait

/** `GET /slop/rooms/{id}`: the waiting room with the tag to name next time, or that it is as that tag had
 *  it. */
public sealed interface SlopWaitRead {
    public data class Changed(val wait: SlopWait, val tag: String?) : SlopWaitRead
    public data object Unchanged : SlopWaitRead
}

/** `GET /slop/asking`: whether this person can ask now, and how many more they can ask for. */
public suspend fun CrossyApiClient.slopAsking(): SlopAsking = send(Endpoint("GET", listOf("slop", "asking")), SlopAsking)

/** `POST /slop/rooms`: a waiting room with the ask in it; or with [roomId], `POST /slop/rooms/{id}/asks`,
 *  another try in the same one. `SLOP_RUNNING` says where the one they have running is. */
public suspend fun CrossyApiClient.askSlop(body: AskSlopRequest, roomId: String? = null): SlopWait = send(
    Endpoint(
        "POST", if (roomId == null) listOf("slop", "rooms") else listOf("slop", "rooms", roomId, "asks"),
        body = encode(AskSlopRequest.serializer(), body), secret = true,
    ),
    SlopWait,
)

/** `GET /slop/rooms/{id}`. [ifNoneMatch] is the last answer's tag, whole, and null for the first ask. */
public suspend fun CrossyApiClient.slopWait(roomId: String, ifNoneMatch: String?): SlopWaitRead {
    val (wait, tag) = sendIfChanged(Endpoint("GET", listOf("slop", "rooms", roomId), headers = unless(ifNoneMatch), secret = true), SlopWait)
        ?: return SlopWaitRead.Unchanged
    return SlopWaitRead.Changed(wait, tag)
}

/** `PATCH /slop/rooms/{id}/me`: the square to start on. Null takes it back. */
public suspend fun CrossyApiClient.startSlop(roomId: String, start: Int?) {
    sendNoContent(Endpoint("PATCH", listOf("slop", "rooms", roomId, "me"), body = encode(SlopStartRequest.serializer(), SlopStartRequest(start))))
}

/** `DELETE /slop/rooms/{id}/ask`: stop the ask that is running. When the puzzle was first, the answer has
 *  its game. */
public suspend fun CrossyApiClient.stopSlop(roomId: String): SlopWait =
    send(Endpoint("DELETE", listOf("slop", "rooms", roomId, "ask"), secret = true), SlopWait)

/** `PATCH /slop/asks/{id}`: keep the words from the friends in the room, or show them. */
public suspend fun CrossyApiClient.keepSlopWords(askId: String, wordsPrivate: Boolean) {
    sendNoContent(
        Endpoint("PATCH", listOf("slop", "asks", askId), body = encode(SlopKeepWordsRequest.serializer(), SlopKeepWordsRequest(wordsPrivate))),
    )
}

/** `GET /slop/link/{token}`: what a stranger who holds the link may read. It asks as nobody. */
public suspend fun CrossyApiClient.slopLinkView(token: SlopToken): SlopLinkView =
    send(Endpoint("GET", listOf("slop", "link", token.value), signedIn = false, secret = true), SlopLinkView)

/** `POST /slop/link/{token}/join`: into the waiting room, or the game it became. `SLOP_OVER` says `how`. */
public suspend fun CrossyApiClient.joinSlop(token: SlopToken): JoinedSlop =
    send(Endpoint("POST", listOf("slop", "link", token.value, "join"), secret = true), JoinedSlop)
