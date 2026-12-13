// The endgame is what every completed room shows on iOS (ROADMAP 18.5.6, 18.7 for iOS). One
// per-device escape hatch stays while it beds in: any link the app is handed that carries
// `endgame=0` stores an opt-out in UserDefaults, and `endgame=1` clears it. The smallest such
// link is `crossy://endgame?endgame=0`, typed into Safari on the phone; an invite or universal
// link carrying the parameter works too, and still does what it otherwise does. There is no
// visible setting, and the server knows nothing of it.
//
// Opted out, a completed room shows the finished board with the clue slot and its list
// (PostGameSurface.board). The Analysis panel is gone, so there is nothing older to fall back on.

import Foundation

public enum EndgameOptOut {
    /// The UserDefaults key. A launch argument `-endgame.optOut YES` sets it for a run too.
    public static let key = "endgame.optOut"
    /// The query parameter a link carries.
    public static let parameter = "endgame"

    /// What a link asks of the hatch.
    public enum Request: Equatable, Sendable {
        /// `endgame=0`: this device's completed rooms show the finished board.
        case optOut
        /// `endgame=1`: back to the default, the endgame. A no-op on a device that never opted out.
        case restore
    }

    /// The request a link carries, or nil when it carries none.
    public static func request(for url: URL) -> Request? {
        guard let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        else { return nil }
        switch items.last(where: { $0.name == parameter })?.value {
        case "0": return .optOut
        case "1": return .restore
        default: return nil
        }
    }

    /// Store what a link asks for, if it asks.
    public static func apply(_ url: URL, to defaults: UserDefaults = .standard) {
        switch request(for: url) {
        case .optOut: defaults.set(true, forKey: key)
        case .restore: defaults.removeObject(forKey: key)
        case nil: break
        }
    }

    public static func isOptedOut(_ defaults: UserDefaults = .standard) -> Bool {
        defaults.bool(forKey: key)
    }
}

/// What a room shows once it is past solving.
public enum PostGameSurface: Equatable, Sendable {
    /// Solving, or an abandoned room: no endgame (ENDGAME.md ruling 17).
    case solving
    /// The endgame (design/post-game/ENDGAME-SURFACE.md): every completed room's default.
    case endgame
    /// The finished board with the clue slot and its list, nothing else: a device that opted out
    /// (EndgameOptOut), or a composition with no endgame wired (the labs, previews).
    case board

    public static func choose(status: RoomStatus, endgameOn: Bool) -> PostGameSurface {
        guard status == .completed else { return .solving }
        return endgameOn ? .endgame : .board
    }

    public var showsEndgame: Bool { self == .endgame }
    /// The clue slot and its list, the deck's row with the reaction key: the room's own chrome,
    /// standing unless the endgame takes the bay.
    public var keepsTheSlot: Bool { self != .endgame }
}
