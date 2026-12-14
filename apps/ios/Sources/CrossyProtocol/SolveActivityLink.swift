// The Live Activity's tap target: `crossy://room/<gameId>`. Tapping the island or the
// lock-screen card opens the app through its one URL router (CrossyUI DeepLinkRouter),
// which reads the game id back and returns to that room. The widget builds the link from
// the game id the activity was requested with (SolveActivityAttributes.gameId).
//
// It lives here because CrossyProtocol is the one package product the widget extension
// links, so the builder and the reader are defined once, visible to the widget, the app's
// router and the headless tests alike. A custom-scheme link, not a universal one: it never
// leaves the device, and no web route needs to answer it.

import Foundation

public enum SolveActivityLink {
    public static let scheme = "crossy"
    public static let host = "room"

    /// The link that returns to `gameId`'s room, or nil when there is no id (a fixture
    /// room, or an activity requested before the id rode the attributes): the tap then
    /// just opens the app.
    public static func url(gameId: String?) -> URL? {
        guard let gameId, !gameId.isEmpty else { return nil }
        var components = URLComponents()
        components.scheme = scheme
        components.host = host
        components.path = "/" + gameId
        return components.url
    }

    /// The game id a room link names, or nil for any other shape (including a room link
    /// that names no room).
    public static func gameId(from url: URL) -> String? {
        guard url.scheme == scheme, url.host == host else { return nil }
        return url.pathComponents.dropFirst().first(where: { !$0.isEmpty })
    }
}
