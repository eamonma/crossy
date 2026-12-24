// The plan's routes (PROTOCOL.md section 12f). Both are a full account's: a guest has no plan, and asks for
// neither.
import CrossyProtocol

@available(macOS 12.0, iOS 15.0, tvOS 15.0, watchOS 8.0, *)
extension CrossyAPIClient {
    /// `GET /me/usage`: the caller's plan and what is left of each limit.
    public func usage() async throws -> Usage {
        try await send(Endpoint(method: "GET", path: ["me", "usage"]))
    }

    /// `DELETE /me/usage/card`: the card that says the plan is now Deluxe has been closed, on every device.
    public func closePlanCard() async throws {
        try await sendNoContent(Endpoint(method: "DELETE", path: ["me", "usage", "card"]))
    }
}
