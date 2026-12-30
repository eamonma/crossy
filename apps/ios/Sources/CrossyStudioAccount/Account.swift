// Puzzles kept in the maker's account as well as on the phone (design/studio/ARCHITECTURE.md, section
// 4.3), in the Studio's own terms: nothing in this file knows of a route or a status code. The twin of
// apps/web/src/studio/contracts/account.ts. Times are whole milliseconds since 1970.
import CrossyStudio

/// A document as the account has it, and the account's save counter for it.
public struct Held: Sendable, Equatable, Unlogged {
    public let revision: Int
    public let document: StudioDocument

    public init(revision: Int, document: StudioDocument) {
        self.revision = revision
        self.document = document
    }
}

/// Any call can meet these.
public enum NoAnswer: Sendable, Equatable {
    /// Nothing was heard, so the call may have landed. The account can say how long to wait.
    case offline(retryAfter: Int? = nil)
    case notSignedIn
}

/// Why the account will not take a document. Sending the same one again would not help.
public enum Refusal: Sendable, Equatable {
    case tooLarge
    /// The account holds as many puzzles as it can.
    case tooMany
    case other
}

/// What the account says to a call about one puzzle.
public enum AccountAnswer: Sendable, Equatable {
    /// Also for a document the account already holds, so any save can be sent again.
    case saved(revision: Int)
    /// Another save landed first. Nothing was written.
    case changedElsewhere
    case opened(Held, savedAt: Int, createdAt: Int)
    /// Still at the revision the caller named.
    case unchanged
    /// To the trash, or out of it.
    case removed
    case restored
    /// In the account's trash. Nothing was written.
    case deleted
    /// The account has no such puzzle, not even in its trash.
    case gone
    /// This app and the account disagree about the format: a newer app is needed.
    case tooNew
    case refused(Refusal)
    case none(NoAnswer)
}

public enum Shelf: Sendable, Equatable {
    case kept
    case deleted
}

/// One maker's puzzles in their account. Every call answers, in a bounded time, and never throws, and any
/// of them can be repeated.
@MainActor
public protocol AccountPort: Sendable {
    /// Every puzzle, or every one in the trash.
    func list(_ shelf: Shelf) async -> Result<[ListedPuzzle], NoAnswer>
    /// `known`: the revision the caller has, if any.
    func open(_ id: String, known: Int?) async -> AccountAnswer
    /// The id is the phone's, so a puzzle can start offline.
    func create(_ id: String, _ document: StudioDocument) async -> AccountAnswer
    /// `keepPrevious`: keep the document this one replaces as a version, in the same step.
    func save(
        _ id: String, _ document: StudioDocument, from: Int, keepPrevious: Bool
    ) async -> AccountAnswer
    func remove(_ id: String) async -> AccountAnswer
    func restore(_ id: String) async -> AccountAnswer
}

extension NoAnswer: Error {}

/// Two sets of changes to one document. A clash is when they touch the same entry (INV-S7).
public typealias Merge = (
    _ base: StudioDocument, _ mine: StudioDocument, _ theirs: StudioDocument
) -> Merged

// MARK: - What the phone remembers

/// A document sent and not answered yet.
public struct Sent: Sendable, Equatable, Unlogged {
    public let document: StudioDocument
    /// The revision it replaces. Nil: it is the puzzle's first save.
    public let from: Int?
    public let keepPrevious: Bool

    public init(document: StudioDocument, from: Int?, keepPrevious: Bool) {
        self.document = document
        self.from = from
        self.keepPrevious = keepPrevious
    }
}

/// What the phone remembers about a puzzle's account copy, so the app can end at any moment.
public struct SyncRecord: Sendable, Equatable {
    /// The last document the account confirmed. Nil: none yet.
    public let base: Held?
    public let sent: Sent?

    public init(base: Held? = nil, sent: Sent? = nil) {
        self.base = base
        self.sent = sent
    }
}

/// Where the open puzzle stands with the account.
public enum SyncStatus: Sendable, Equatable {
    /// Never put in the account, though this maker's new puzzles go there.
    case here
    case saved
    case saving
    /// There are changes the account does not have. They are on the phone, and go by themselves.
    case offline
    case notSignedIn
    /// Deleted in the account, from another device. This phone keeps its copy.
    case deleted
    /// It was in the account and is not any more. This phone keeps its copy for the same maker, and never
    /// puts it back by itself: they may have deleted the account.
    case gone
    case tooNew
    case refused(Refusal)
}

public struct SyncNotice: Sendable, Equatable {
    public let status: SyncStatus
    /// Clashes since the puzzle was opened. The other copy of each is kept as a version.
    public let clashes: Int
    /// The account has some copy of the puzzle, this one or an earlier one.
    public let there: Bool
    /// What the account holds, while that is everything there is here.
    public let held: Held?
}

/// What the phone's list keeps beside each puzzle that belongs to an account.
public struct AccountMark: Sendable, Equatable {
    public let owner: String
    /// The account's revision, once it has one.
    public var revision: Int?
    /// The phone's revision that the account has. Another number, or nil, is work to send.
    public var saved: Int?
    /// The account has it in the trash.
    public var isDeleted = false
    /// The account no longer has it. It is still its owner's, and only they see it here.
    public var isGone = false
    /// People could start a room on it, when this phone last heard.
    public var isPublished = false

    public init(owner: String) { self.owner = owner }
}

// MARK: - Puzzles in a list

/// The small picture of a grid and the title, worked out when a puzzle is saved so a list never reads
/// whole documents.
public struct PuzzleSummary: Sendable, Equatable, Codable, Unlogged {
    /// Empty when the maker has not named it.
    public var title: String
    public var rows: Int
    public var cols: Int
    /// Black squares.
    public var blocks: [Int]
    /// Squares with a letter, and how many could have one.
    public var filled: [Int]
    public var openSquares: Int

    public init(
        title: String, rows: Int, cols: Int, blocks: [Int], filled: [Int], openSquares: Int
    ) {
        self.title = title
        self.rows = rows
        self.cols = cols
        self.blocks = blocks
        self.filled = filled
        self.openSquares = openSquares
    }

    public init(_ document: StudioDocument) {
        let squares = document.grid.squares
        let blocks = squares.indices.filter { squares[$0].kind != .open }
        // As the server trims a title for its own list.
        let words = document.meta.title.drop(while: \.isWhitespace)
        let end = words.lastIndex { !$0.isWhitespace }
        self.init(
            title: end.map { String(words[...$0]) } ?? "", rows: document.grid.rows,
            cols: document.grid.cols, blocks: blocks,
            filled: squares.indices.filter { squares[$0].fill != nil },
            openSquares: squares.count - blocks.count)
    }
}

/// A puzzle as the account lists it.
public struct ListedPuzzle: Sendable, Equatable, Identifiable {
    public let id: String
    public let summary: PuzzleSummary
    public let revision: Int
    public let createdAt: Int
    public let savedAt: Int
    public let deletedAt: Int?
    /// Published, and a room can be started on it.
    public let isPublished: Bool

    public init(
        id: String, summary: PuzzleSummary, revision: Int, createdAt: Int, savedAt: Int,
        deletedAt: Int? = nil, isPublished: Bool = false
    ) {
        self.id = id
        self.summary = summary
        self.revision = revision
        self.createdAt = createdAt
        self.savedAt = savedAt
        self.deletedAt = deletedAt
        self.isPublished = isPublished
    }
}

/// A puzzle on this phone, whoever's it is.
public struct DevicePuzzle: Sendable, Equatable, Identifiable {
    public let id: String
    public var summary: PuzzleSummary
    /// The phone's own save counter.
    public var revision: Int
    public var createdAt: Int
    public var savedAt: Int
    /// When it was deleted. It can be restored for 30 days after.
    public var deletedAt: Int?
    /// Nil: this puzzle is on this phone only.
    public var account: AccountMark?
}

/// A row of the maker's list, wherever the puzzle is.
public struct ShownPuzzle: Sendable, Equatable, Identifiable {
    public let id: String
    public var summary: PuzzleSummary
    public var createdAt: Int
    public var savedAt: Int
    public var deletedAt: Int?
    /// On this phone only, and the maker can save it to their account.
    public var canSaveToAccount = false
    /// As this phone last heard, from the account or from publishing it here.
    public var isPublished = false
    /// It was in this maker's account and is not any more.
    public var isGoneFromAccount = false
}

// MARK: - Who is here

/// Who is signed in, as far as the Studio cares.
public struct MakerSession: Sendable, Equatable {
    /// Nil: nobody, or a guest.
    public let account: String?
    /// May put a new puzzle in the account. Reading and saving the ones there never asks this.
    public let mayStart: Bool
    /// Nothing may be sent for this account: it is being deleted. Its puzzles still show here.
    public let isPaused: Bool

    public init(account: String?, mayStart: Bool, isPaused: Bool = false) {
        self.account = account
        self.mayStart = mayStart
        self.isPaused = isPaused
    }

    public static let nobody = MakerSession(account: nil, mayStart: false)
}

@MainActor
public protocol SessionSource: AnyObject {
    var now: MakerSession { get }
    /// Told when any of it changes.
    var changed: Listeners { get }
}

/// A good moment to ask the account again.
public enum Moment: Sendable {
    /// Now and then while the Studio is on screen.
    case tick
    /// The app came back to the front, or someone asked.
    case look
    /// A call that failed may work now.
    case online
}
