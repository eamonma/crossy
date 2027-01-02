// The one URL router both of CrossyApp's handlers call (.onOpenURL and
// .onContinueUserActivity). Under the SwiftUI app lifecycle a tapped Universal Link can
// arrive at either handler, so what a URL means must not depend on which one fired: a
// magic link is completed, a play hand-off plays, an invite joins, a tapped Live Activity
// returns to its room, wherever it lands. Pure over the URL so SwiftPM pins every shape;
// Android's DeepLinkRouter is the twin (the room link is iOS-only: Android has no Live
// Activity).

import CrossyProtocol
import Foundation

/// What a URL handed to the app resolves to. A file another app opens in Crossy arrives as a URL too.
public enum DeepLinkRoute: Equatable, Sendable {
    /// A Supabase email link (https `/auth/confirm` or `crossy://auth/confirm`).
    case magicLink(AuthConfirmLink)
    /// `crossy://play/<puzzleId>`: the Safari extension's "Play in Crossy" hand-off.
    case play(puzzleId: String)
    /// Any invite shape InviteScan recognizes (https or `crossy://game/...`).
    case invite(code: String)
    /// `crossy://room/<gameId>`: a tapped Live Activity returning to its room (SolveActivityLink).
    /// Also a room's address with no invite in it, `https://crossy.party/game/<gameId>`, as a
    /// browser's address bar has it. No code rides either; the room says so to a non-member.
    case room(gameId: String)
    /// `https://crossy.party/crew/<token>`, or `crossy://crew/<token>` from its page on the web: a crew's
    /// link (PROTOCOL.md section 12d). The token is a secret and does not print.
    case crew(CrewToken)
    /// `https://crossy.party/slop/<token>`, or `crossy://slop/<token>` from its page on the web: a waiting
    /// room's link (PROTOCOL.md section 12e). The token is a secret and does not print.
    case slop(SlopToken)
    /// A puzzle file, from Share or Open in Crossy in another app.
    case file(URL)
    /// A page of Crossy's that the app was handed and has no screen for. The browser has one.
    case web(URL)
    /// Nothing the app acts on, including the `crossy://auth/callback` OAuth hop that
    /// ASWebAuthenticationSession owns.
    case ignore
}

public enum DeepLinkRouter {
    /// Classify `url`. The magic link is the first link checked so its path never reaches the
    /// invite parser; `play` is its own host and terminal; the `auth` host never digests as
    /// an invite (its `/callback` belongs to the sign-in session).
    public static func route(_ url: URL) -> DeepLinkRoute {
        if url.isFileURL { return .file(url) }
        if let link = AuthConfirm.link(fromURL: url) { return .magicLink(link) }

        if url.scheme == AuthConfirm.customScheme, url.host == "play" {
            guard let puzzleId = url.pathComponents.dropFirst().first(where: { !$0.isEmpty })
            else { return .ignore }
            return .play(puzzleId: puzzleId)
        }

        if url.scheme == SolveActivityLink.scheme, url.host == SolveActivityLink.host {
            guard let gameId = SolveActivityLink.gameId(from: url) else { return .ignore }
            return .room(gameId: gameId)
        }

        if url.host == "auth" { return .ignore }

        if let code = InviteScan.code(fromPayload: url.absoluteString) {
            return .invite(code: code)
        }
        if let gameId = roomAddress(url) { return .room(gameId: gameId) }
        // Last of all, so a link that meant something before these means it still.
        return secret(url, of: "crew") { CrewToken($0).map(DeepLinkRoute.crew) }
            ?? secret(url, of: "slop") { SlopToken($0).map(DeepLinkRoute.slop) }
            ?? .ignore
    }

    private static func roomAddress(_ url: URL) -> String? {
        let path = url.pathComponents.filter { $0 != "/" }
        guard url.scheme == "https", url.host == "crossy.party", path.count == 2, path[0] == "game"
        else { return nil }
        return path[1]
    }

    /// The link of a crew or a waiting room, `kind`. One of the web's that is not whole is the web page's
    /// to explain.
    private static func secret(_ url: URL, of kind: String, _ read: (String) -> DeepLinkRoute?) -> DeepLinkRoute? {
        let path = url.pathComponents.filter { $0 != "/" }
        if url.scheme == "crossy", url.host == kind { return path.count == 1 ? read(path[0]) : nil }
        guard url.scheme == "https", url.host == "crossy.party", path.first == kind else { return nil }
        return path.count == 2 ? read(path[1]) ?? .web(url) : .web(url)
    }
}

/// Admits a magic link unless the same token arrived moments ago. If iOS delivers one tap to
/// both handlers, the second copy must not re-verify a spent token (that would flip a fresh
/// sign-in to failed). The window is short so a deliberate re-tap later (after a network
/// failure) still retries; after a success the auth machine refuses a second sign-in anyway.
/// A link from a newer email carries a different token hash and is always admitted.
public struct MagicLinkGate: Sendable {
    /// Long enough to swallow a double delivery of one tap, short enough to never block a
    /// person tapping the link again.
    public static let window: TimeInterval = 5

    private var last: (tokenHash: String, at: Date)?

    public init() {}

    public mutating func admit(_ link: AuthConfirmLink, now: Date = Date()) -> Bool {
        if let last, last.tokenHash == link.tokenHash,
            now.timeIntervalSince(last.at) < Self.window
        {
            return false
        }
        last = (link.tokenHash, now)
        return true
    }
}
