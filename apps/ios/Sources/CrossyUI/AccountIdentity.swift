// The signed-in person as the Settings tree renders them: plain data the composition
// root maps from the auth session and the /me profile (AD-2: the screens never see
// CrossyAPI or the auth machine).

import CrossyDesign

/// How the account signed in, as Settings names it (the Account row's trailing value
/// and the Account page's "Signed in with ..." line). The composition root maps the
/// auth layer's provider marker into this; nil means a restored session remembers none.
public enum AccountProvider: Sendable, Equatable, CaseIterable {
    case discord
    case apple
    case email
    case hisbaan

    /// The provider code the catalog's selects branch on (`settings.root.provider`,
    /// `settings.account.signedIn` in copy/settings.yaml), the same on every platform.
    public var code: String {
        switch self {
        case .discord: return "discord"
        case .apple: return "apple"
        case .email: return "email"
        case .hisbaan: return "hisbaan"
        }
    }
}

public struct AccountIdentity: Sendable, Equatable {
    public let userId: String
    /// The display name from /me; nil before /me lands or for a nameless account, which
    /// the Profile row reads as "Add your name".
    public let displayName: String?
    /// The provider the session remembers, nil when unknown.
    public let provider: AccountProvider?
    /// A guest account (an anonymous session): the name reads "Guest" and stays
    /// read-only, and the footers take their guest variants.
    public let isGuest: Bool
    /// The opaque avatar URL when one is known, layered over the initial puck exactly
    /// as in the room (PROTOCOL.md §4). nil renders the colored initial alone.
    public let avatarUrl: String?
    /// The features `GET /me` names for the account (PROTOCOL.md section 12), nil until it has answered.
    public let features: [String]?

    public init(
        userId: String,
        displayName: String?,
        provider: AccountProvider?,
        isGuest: Bool = false,
        avatarUrl: String? = nil,
        features: [String]? = nil
    ) {
        self.userId = userId
        self.displayName = displayName
        self.provider = provider
        self.isGuest = isGuest
        self.avatarUrl = avatarUrl
        self.features = features
    }

    /// The identity as a roster member under `name`, so the puck reuses RosterPuckView
    /// verbatim (color from the id, initial from the name, avatar layered when
    /// present). A solo self-puck: always connected, never host or spectator here.
    func rosterMember(name: String?) -> RosterMember {
        RosterMember(
            userId: userId,
            displayName: name ?? "",
            wireColor: "",
            avatarUrl: avatarUrl,
            isHost: false,
            isSpectator: false,
            connected: true)
    }

    /// The person's own roster color: the trace's cursor wears it, as their cursor does
    /// in a room (people are the only color, DESIGN.md §1).
    var identityColor: IdentityColor { IdentityRoster.color(for: userId) }
}
