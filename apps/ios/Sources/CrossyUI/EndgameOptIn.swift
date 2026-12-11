// The endgame ships dark (ROADMAP Phase 18, Wave 18.5). Nobody sees it unless their device opted
// in, the web's model (`?endgame=1` on any app URL, stored per browser) carried to the app: any
// link the app is handed that carries `endgame=1` stores the flag in UserDefaults, and
// `endgame=0` clears it. The smallest such link is `crossy://endgame?endgame=1`, typed into
// Safari on the phone; an invite or universal link carrying the parameter works too, and still
// does what it otherwise does. There is no visible setting, and the server knows nothing of it.
//
// With the flag off, the completed room is exactly today's post-game (PostGameSurface).

import Foundation

public enum EndgameOptIn {
    /// The UserDefaults key. A launch argument `-endgame.optIn YES` sets it for a run too.
    public static let key = "endgame.optIn"
    /// The query parameter a link carries.
    public static let parameter = "endgame"

    /// The change a link asks for: true for `endgame=1`, false for `endgame=0`, nil otherwise.
    public static func change(for url: URL) -> Bool? {
        guard let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        else { return nil }
        switch items.last(where: { $0.name == parameter })?.value {
        case "1": return true
        case "0": return false
        default: return nil
        }
    }

    /// Store what a link asks for, if it asks.
    public static func apply(_ url: URL, to defaults: UserDefaults = .standard) {
        guard let on = change(for: url) else { return }
        if on { defaults.set(true, forKey: key) } else { defaults.removeObject(forKey: key) }
    }

    public static func isOn(_ defaults: UserDefaults = .standard) -> Bool {
        defaults.bool(forKey: key)
    }
}

/// What a room shows once it is past solving. The one decision the flag makes.
public enum PostGameSurface: Equatable, Sendable {
    /// Solving, or an abandoned room: the flag changes nothing.
    case solving
    /// Today's post-game: the Analysis panel, the mosaic, titles and share.
    case analysis
    /// The endgame (design/post-game/ENDGAME-SURFACE.md): the board and the play in the bay.
    case endgame

    public static func choose(status: RoomStatus, endgameOn: Bool) -> PostGameSurface {
        guard status == .completed else { return .solving }
        return endgameOn ? .endgame : .analysis
    }

    public var showsEndgame: Bool { self == .endgame }
    /// The clue slot and its Analysis door, the reaction key and the summon after the bloom:
    /// everything a completed room has today, untouched unless the endgame takes the bay.
    public var keepsTodaysChrome: Bool { self != .endgame }
}
