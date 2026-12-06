// Arrival copy (EXPERIENCE.md §5, ID-5): plain and warm, controls that say what
// happens, errors that say what went wrong and what to do, without apology. Lexicon
// sentences are verbatim contract; everything else here follows their voice. Errors
// key on the stable §12 code STRING (PROTOCOL.md §12), one human sentence per code:
// CrossyUI does not import CrossyProtocol (AD-2), and the codes are strings on the
// wire anyway, so the composition root passes the code through and the raw string
// never reaches the screen.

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
}

/// The legal page a footer button asks for. Screens signal this intent through
/// `onOpenLegal` and never hold URLs (AD-2); the composition root maps it to the
/// web origin's live page and presents an in-app Safari sheet.
public enum LegalPage: Sendable, Equatable {
    case privacy
    case terms
}

public enum ArrivalCopy {
    // MARK: - Arrival and shell: the catalog

    // The sign-in screen, its "Continue another way" sheet, the email code steps, the
    // first-run name prompt and the tab names live in copy/arrival.yaml, copy/shell.yaml
    // and copy/common.yaml, read through the generated `Copy` accessors
    // (docs/design/copy-catalog.md).

    /// The OTP length Supabase is configured for (8 digits). One constant the field cap,
    /// the Verify gate, and the field prompt's width all agree with, so the entry can never
    /// drift from the server's length.
    public static let emailOTPCodeLength = 8

    // MARK: - Rooms (lexicon: home is Rooms; the title is `Copy.shell.nav.rooms`)

    /// The empty state is an invitation, not a void: one line, then the standing
    /// actions carry the rest.
    public static let roomsEmpty = "No rooms yet. Join a friend's room with a code."
    /// The quiet caps label over the trailing shelf that gathers finished rooms, so the
    /// live rooms stay current up top (the web's grammar, Home.tsx). The same word the web
    /// shelf uses. Rendered only when at least one room is solved.
    public static let roomsSolvedSection = "Solved"
    /// The quiet caps label over the trailing shelf that gathers host-ended rooms, below the
    /// "Solved" shelf (the web's grammar, Home.tsx). The same word the web shelf uses.
    /// Rendered only when at least one room was abandoned.
    public static let roomsEndedSection = "Ended"

    // MARK: - Join (the top affordance and its camera-first panel)

    /// The top-trailing capsule on Rooms: one word, the glyph carries the how.
    public static let joinAffordance = "Join"
    /// The panel title: a room is what you join, however the code arrives.
    public static let joinTitle = "Join a room"
    /// Under the viewport, before the field: the typed path is always standing.
    public static let joinTypeInstead = "or type the code"
    /// The camera refused or absent: one plain sentence in the viewport, the field
    /// still beneath it (never a dead end).
    public static let joinScanDenied =
        "The camera's off for Crossy. Type the code, or turn it on in Settings."
    public static let joinAction = "Join"

    // MARK: - Puzzles (the library tab: what you've uploaded, browse-only until the
    // create-flow slice; the title is `Copy.shell.nav.puzzles`)

    /// The empty state names the one place uploads happen today; the tab never
    /// pretends to an upload flow it doesn't have.
    public static let puzzlesEmpty = "No puzzles yet. Upload one on the web and it shows up here."
    /// The one action on a puzzle card: start a fresh game from that upload (the
    /// replay-without-reupload path the empty state points at). The web gallery uses
    /// the same words.
    public static let puzzleStartGame = "New game"
    /// The card's in-flight label while `POST /games` is out, the web's "Starting..."
    /// with the same voice.
    public static let puzzleStarting = "Starting"
    /// A failed start stays on the list and lets the card recover (a toast would be
    /// noise); the one line reads inline, keyed on the §12 code.
    public static func puzzleStartFailure(forCode code: String?) -> String {
        switch code {
        case nil:
            return "Couldn't reach Crossy to start the game. Try again."
        case "FULL_ACCOUNT_REQUIRED":
            return "Starting a game needs a signed-in account."
        case "UNAUTHORIZED":
            return "Your sign-in expired. Sign in again, then start the game."
        case "PUZZLE_NOT_FOUND":
            return "That puzzle is no longer available."
        default:
            return "Couldn't start the game. Try again."
        }
    }

    // MARK: - Settings: the catalog

    // Every Settings string, visible and spoken, lives in copy/settings.yaml and reads
    // through the generated `Copy.settings` accessors (docs/design/copy-catalog.md). The
    // maps that choose among them (codes, providers, presets, switch values) are in
    // SettingsCopyMaps.swift.

    // MARK: - Errors, keyed on stable codes only (PROTOCOL.md §12)

    /// One human sentence per §12 code. An unknown code (the vocabulary grows, §12
    /// says so) degrades to the plain fallback; the raw code never renders.
    public static func sentence(forCode code: String?) -> String {
        switch code {
        case nil:
            return "Couldn't reach Crossy. Check your connection and try again."
        case "GAME_NOT_FOUND":
            // Lexicon verbatim: join failure.
            return "That code doesn't match any room."
        case "DENIED":
            // Lexicon verbatim: kicked; on a join the denylist is the only cause.
            return "The host removed you from this room."
        case "UNAUTHORIZED":
            return "Your sign-in expired. Sign in again."
        case "FULL_ACCOUNT_REQUIRED":
            return "This needs a signed-in account."
        case "VALIDATION":
            return "That isn't a code Crossy recognizes."
        default:
            return "Something went wrong. Try again."
        }
    }
}
