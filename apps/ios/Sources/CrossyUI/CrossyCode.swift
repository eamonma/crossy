// The codes Crossy shows on a screen for a phone to read, told apart, so that a sheet looking for one can
// say what another is in place of saying nothing. A code that is none of these (a menu, a Wi-Fi card) is
// passed over.

import CrossyCopy
import Foundation

public enum CrossyCode: CaseIterable, Sendable {
    /// A room's invite: a room's share menu, and a TV in a room that people can still join.
    case invite
    /// A TV waiting to show a room.
    case tv
    /// A finished puzzle's page: a finished room's share menu, and its TV.
    case finished
    /// The page for installing the app.
    case app

    /// The code `payload` is, when it is a link of ours.
    public static func read(_ payload: String) -> CrossyCode? {
        guard let url = URLComponents(string: payload.trimmingCharacters(in: .whitespacesAndNewlines)),
            url.scheme == "https", let host = url.host, ["crossy.ing", "crossy.party"].contains(host)
        else { return nil }
        let path = url.path.split(separator: "/")
        if path.count == 2, path[0] == "tv" { return .tv }
        if path.count == 2, path[0] == "s" { return .finished }
        if path == ["ios"] { return .app }
        return InviteScan.code(fromPayload: payload) == nil ? nil : .invite
    }

    /// What Join a room says of this code; nil for the one it takes.
    var whereJoining: String? {
        switch self {
        case .invite: nil
        case .tv: Copy.join.scanned.tv
        case .finished: Copy.join.scanned.finished
        case .app: Copy.join.scanned.app
        }
    }

    /// What Show on a TV says of this code; nil for the one it takes.
    var whereShowingOnTV: String? {
        switch self {
        case .tv: nil
        case .invite: Copy.remote.tv.scanned.invite
        case .finished: Copy.remote.tv.scanned.finished
        case .app: Copy.remote.tv.scanned.app
        }
    }
}
