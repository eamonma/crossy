// The caller's colour in a room (PROTOCOL.md section 12g).
import CrossyProtocol
import Foundation

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
extension CrossyAPIClient {
    /// `GET /games/{id}/colour`: the caller's own, and the ones they may change to.
    public func roomColour(gameId: String) async throws -> RoomColour {
        try await send(Endpoint(method: "GET", path: ["games", gameId, "colour"]))
    }

    /// `PUT /games/{id}/colour`. `COLOUR_TAKEN` carries what is free now, `GAME_ENDED` says `how`.
    public func changeRoomColour(gameId: String, to slot: Int) async throws -> RoomColour {
        try await send(
            Endpoint(
                method: "PUT", path: ["games", gameId, "colour"],
                body: try encode(ChangeColourRequest(slot: slot))))
    }
}
