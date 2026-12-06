// The one URL router both of CrossyApp's handlers call (.onOpenURL and
// .onContinueUserActivity). Under the SwiftUI app lifecycle a tapped Universal Link can
// arrive at either handler, so what a URL means must not depend on which one fired: a
// magic link is completed, a play hand-off plays, an invite joins, wherever it lands.
// Pure over the URL so SwiftPM pins every shape; Android's DeepLinkRouter is the twin.

import Foundation

/// What a URL handed to the app resolves to.
public enum DeepLinkRoute: Equatable, Sendable {
    /// A Supabase email link (https `/auth/confirm` or `crossy://auth/confirm`).
    case magicLink(AuthConfirmLink)
    /// `crossy://play/<puzzleId>`: the Safari extension's "Play in Crossy" hand-off.
    case play(puzzleId: String)
    /// Any invite shape InviteScan recognizes (https or `crossy://game/...`).
    case invite(code: String)
    /// Nothing the app acts on, including the `crossy://auth/callback` OAuth hop that
    /// ASWebAuthenticationSession owns.
    case ignore
}

public enum DeepLinkRouter {
    /// Classify `url`. The magic link is checked first so its path never reaches the
    /// invite parser; `play` is its own host and terminal; the `auth` host never digests as
    /// an invite (its `/callback` belongs to the sign-in session).
    public static func route(_ url: URL) -> DeepLinkRoute {
        if let link = AuthConfirm.link(fromURL: url) { return .magicLink(link) }

        if url.scheme == AuthConfirm.customScheme, url.host == "play" {
            guard let puzzleId = url.pathComponents.dropFirst().first(where: { !$0.isEmpty })
            else { return .ignore }
            return .play(puzzleId: puzzleId)
        }

        if url.host == "auth" { return .ignore }

        guard let code = InviteScan.code(fromPayload: url.absoluteString) else { return .ignore }
        return .invite(code: code)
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
