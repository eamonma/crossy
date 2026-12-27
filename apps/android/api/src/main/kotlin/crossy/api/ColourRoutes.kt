// The caller's colour in a room (PROTOCOL.md section 12g). Twin of apps/ios ColourRoutes.swift.

package crossy.api

import crossy.api.CrossyApiClient.Endpoint
import crossy.protocol.ChangeColourRequest
import crossy.protocol.RoomColour

/** `GET /games/{id}/colour`: the caller's own, and the ones they may change to. */
public suspend fun CrossyApiClient.roomColour(gameId: String): RoomColour =
    send(Endpoint("GET", listOf("games", gameId, "colour")), RoomColour.serializer())

/** `PUT /games/{id}/colour`. `COLOUR_TAKEN` carries what is free now, `GAME_ENDED` says `how`. */
public suspend fun CrossyApiClient.changeRoomColour(gameId: String, to: Int): RoomColour = send(
    Endpoint("PUT", listOf("games", gameId, "colour"), body = encode(ChangeColourRequest.serializer(), ChangeColourRequest(to))),
    RoomColour.serializer(),
)
