// Arrival's types and the namespace its copy maps hang from. No wording lives here: every
// arrival, shell, lobby and Settings word is in copy/<surface>.yaml and reads through the
// generated `Copy` accessors (docs/design/copy-catalog.md). Errors key on the stable §12
// code STRING (PROTOCOL.md §12): CrossyUI does not import CrossyProtocol (AD-2), and the
// codes are strings on the wire anyway, so the composition root passes the code through
// and the raw string never reaches the screen.

/// A failed arrival call as the screens consume it: the stable code when the server
/// spoke, nil when the network never answered. The sentence derives from the code
/// alone, never from server prose.
public struct ArrivalFailure: Error, Equatable, Sendable {
    /// The §12 code string (`GAME_NOT_FOUND`, `DENIED`, ...), or nil for network
    /// weather (nothing was judged).
    public let code: String?

    public init(code: String?) {
        self.code = code
    }

    /// Network weather: no server verdict, retrying can help.
    public static let offline = ArrivalFailure(code: nil)

    public var sentence: String { ArrivalCopy.sentence(forCode: code) }

    /// DENIED is honest and final (EXPERIENCE.md §3 Join): the denylist does not
    /// change on retry, so the join screen stops inviting one.
    public var isFinal: Bool { code == "DENIED" }

    /// Asking again may be answered otherwise: the network or the server failed, rather than
    /// answered about this account and this room.
    var mayPass: Bool {
        switch code {
        case "GAME_NOT_FOUND", "NOT_PARTICIPANT", "DENIED", "UNAUTHORIZED": return false
        default: return true
        }
    }
}

/// The legal page a footer button asks for. Screens signal this intent through
/// `onOpenLegal` and never hold URLs (AD-2); the composition root maps it to the
/// web origin's live page and presents an in-app Safari sheet.
public enum LegalPage: Sendable, Equatable {
    case privacy
    case terms
}

/// The copy maps' namespace. The maps that choose a catalog message by code, provider,
/// preset or switch value are in ArrivalCopyMaps.swift (the lobby's errors) and
/// SettingsCopyMaps.swift (Settings and the display name); what is left here is not copy.
public enum ArrivalCopy {
    /// The OTP length Supabase is configured for (8 digits). One constant the field cap,
    /// the Verify gate, and the field prompt's width all agree with, so the entry can never
    /// drift from the server's length.
    public static let emailOTPCodeLength = 8
}
