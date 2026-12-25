// The Studio's routes on the core API (PROTOCOL.md section 12c): what each takes and answers, the twin of
// packages/protocol/src/studio/wire.ts. Times are ISO 8601 strings. Only the maker who owns a puzzle is
// ever sent any of this (INV-S10), and none of it prints (INV-S11).
//
// Answers are read by hand from JSONValue, so a document in one arrives as it was sent. A row that does
// not read is dropped alone and a field nobody knows is ignored, since the server may be newer.

/// An answer from one of the Studio's routes.
public protocol StudioAnswer: Sendable {
    /// Nil when it is not the shape the route answers with.
    init?(json: JSONValue)
}

private func rows<Row: StudioAnswer>(_ value: JSONValue?) -> [Row]? {
    guard case .array(let list)? = value else { return nil }
    return list.compactMap(Row.init)
}

/// A list's `next`: a cursor, or null on the last page. The outer nil is one that does not read.
private func next(_ json: JSONObject) -> String?? {
    switch json["next"] {
    case .string(let cursor)?: return .some(cursor)
    case .null?, nil: return .some(nil)
    default: return nil
    }
}

// MARK: - Saving

/// What a create, a save and an undelete answer: where the puzzle now stands.
public struct PuzzleSaved: StudioAnswer, Equatable {
    /// The save counter. The next save names it.
    public let revision: Int
    public let updatedAt: String

    public init?(json: JSONValue) {
        guard let o = json.object, let revision = o.whole("revision"),
            let updatedAt = o.string("updatedAt")
        else { return nil }
        self.revision = revision
        self.updatedAt = updatedAt
    }
}

/// The body of a create and a save. `keepingPrevious`: keep the copy this save replaces, as a version of
/// kind `clash`.
public func putPuzzleBody(_ document: StudioDocument, keepingPrevious: Bool = false) -> JSONValue {
    var body = JSONObject([("document", document.json)])
    if keepingPrevious { body["keepPrevious"] = .string("clash") }
    return .object(body)
}

/// The body of `POST /studio/puzzles/{id}/editions`: publish what is saved at a revision.
public func publishBody(revision: Int) -> JSONValue {
    .object([("revision", .number(revision))])
}

// MARK: - Reading

/// `GET /studio/puzzles/{id}`.
public struct PuzzleOpened: StudioAnswer, Equatable, Unlogged {
    public let id: String
    public let revision: Int
    public let createdAt: String
    public let updatedAt: String
    /// As it was saved. `StudioDocument.open` reads it, and says when it is from a newer Crossy.
    public let document: JSONValue

    public init?(json: JSONValue) {
        guard let o = json.object, let saved = PuzzleSaved(json: json), let id = o.string("id"),
            let createdAt = o.string("createdAt"), let document = o["document"]
        else { return nil }
        self.id = id
        revision = saved.revision
        self.createdAt = createdAt
        updatedAt = saved.updatedAt
        self.document = document
    }
}

/// How far along a puzzle is. Counts alone, no letters.
public struct PuzzleProgress: StudioAnswer, Equatable {
    /// Squares that take a letter, and how many have one.
    public let squares: Int
    public let filled: Int
    /// Entries in the grid, and how many have a clue.
    public let entries: Int
    public let clued: Int

    public init?(json: JSONValue) {
        guard let o = json.object, let squares = o.whole("squares"),
            let filled = o.whole("filled"), let entries = o.whole("entries"),
            let clued = o.whole("clued")
        else { return nil }
        self.squares = squares
        self.filled = filled
        self.entries = entries
        self.clued = clued
    }
}

/// One puzzle in `GET /studio/puzzles`.
public struct AccountPuzzle: StudioAnswer, Equatable, Unlogged {
    public let id: String
    /// Empty when the maker has not named it.
    public let title: String
    public let rows: Int
    public let cols: Int
    /// Nil for a preset this version does not know.
    public let preset: Preset?
    public let progress: PuzzleProgress
    /// The small picture, a string for each row: `#` a block, `_` a void, `o` a square with a letter and
    /// `.` one without.
    public let picture: [String]
    public let revision: Int
    /// How many editions it has, withdrawn ones included.
    public let editions: Int
    /// Its latest edition is not withdrawn, so a room can be started on it.
    public let published: Bool
    public let createdAt: String
    public let updatedAt: String
    /// Only in the trash's list.
    public let deletedAt: String?

    public init?(json: JSONValue) {
        guard let o = json.object, let id = o.string("id"), let title = o.string("title"),
            let rows = o.whole("rows"), let cols = o.whole("cols"),
            let progress = o["progress"].flatMap(PuzzleProgress.init),
            let picture = Self.picture(o["picture"], rows, cols),
            let revision = o.whole("revision"), let editions = o.whole("editions"),
            case .bool(let published)? = o["published"], let createdAt = o.string("createdAt"),
            let updatedAt = o.string("updatedAt")
        else { return nil }
        self.id = id
        self.title = title
        self.rows = rows
        self.cols = cols
        preset = o.string("preset").flatMap(Preset.init)
        self.progress = progress
        self.picture = picture
        self.revision = revision
        self.editions = editions
        self.published = published
        self.createdAt = createdAt
        self.updatedAt = updatedAt
        deletedAt = o.string("deletedAt")
    }

    /// The squares by kind and nothing else: a letter is not a picture (INV-S10).
    private static func picture(_ value: JSONValue?, _ rows: Int, _ cols: Int) -> [String]? {
        guard case .array(let list)? = value else { return nil }
        let lines = list.compactMap(\.string)
        let kinds: Set<UInt8> = [0x23, 0x5F, 0x6F, 0x2E]
        let isPicture = lines.allSatisfy { line in
            line.utf8.count == cols && line.utf8.allSatisfy(kinds.contains)
        }
        return isPicture && lines.count == rows ? lines : nil
    }
}

/// `GET /studio/puzzles`, or the trash.
public struct PuzzleList: StudioAnswer, Equatable {
    public let puzzles: [AccountPuzzle]
    /// Pass it as `cursor` for the next page. Nil on the last.
    public let next: String?

    public init?(json: JSONValue) {
        guard let o = json.object, let puzzles: [AccountPuzzle] = rows(o["puzzles"]),
            let next = CrossyStudio.next(o)
        else { return nil }
        self.puzzles = puzzles
        self.next = next
    }
}

// MARK: - Versions

/// One version in `GET /studio/puzzles/{id}/versions`.
public struct PuzzleVersion: StudioAnswer, Equatable, Unlogged {
    /// Why a version was kept.
    public enum Kind: Sendable, Equatable {
        /// As the maker worked.
        case automatic
        case named
        /// Two devices clashed.
        case clash
        /// Just before a restore.
        case restore
        /// As it was published.
        case edition
        /// A reason a newer server has.
        case other(String)

        init(_ word: String) {
            switch word {
            case "automatic": self = .automatic
            case "named": self = .named
            case "clash": self = .clash
            case "restore": self = .restore
            case "edition": self = .edition
            default: self = .other(word)
            }
        }
    }

    public let id: String
    public let kind: Kind
    /// The maker's name for it.
    public let name: String?
    /// The revision the puzzle was at.
    public let revision: Int
    public let createdAt: String
    public let progress: PuzzleProgress

    public init?(json: JSONValue) {
        guard let o = json.object, let id = o.string("id"), let kind = o.string("kind"),
            let revision = o.whole("revision"), let createdAt = o.string("createdAt"),
            let progress = o["progress"].flatMap(PuzzleProgress.init)
        else { return nil }
        self.id = id
        self.kind = Kind(kind)
        name = o.string("name")
        self.revision = revision
        self.createdAt = createdAt
        self.progress = progress
    }
}

/// `GET /studio/puzzles/{id}/versions`, newest first.
public struct VersionList: StudioAnswer, Equatable {
    public let versions: [PuzzleVersion]
    public let next: String?

    public init?(json: JSONValue) {
        guard let o = json.object, let versions: [PuzzleVersion] = rows(o["versions"]),
            let next = CrossyStudio.next(o)
        else { return nil }
        self.versions = versions
        self.next = next
    }
}

/// `GET /studio/puzzles/{id}/versions/{versionId}`.
public struct VersionOpened: StudioAnswer, Equatable, Unlogged {
    public let version: PuzzleVersion
    /// As it was kept. `StudioDocument.open` reads it.
    public let document: JSONValue

    public init?(json: JSONValue) {
        guard let version = PuzzleVersion(json: json), let document = json.object?["document"]
        else { return nil }
        self.version = version
        self.document = document
    }
}

// MARK: - Publishing

/// One published copy, which never changes but to be withdrawn.
public struct Edition: StudioAnswer, Equatable {
    /// What it changed from the one before it.
    public enum Difference: Sendable, Equatable {
        case first
        /// A withdrawn puzzle, published again as it was.
        case none
        case clues
        /// Anything in the grid, its letters included.
        case grid
        case other(String)

        init(_ word: String) {
            switch word {
            case "first": self = .first
            case "none": self = .none
            case "clues": self = .clues
            case "grid": self = .grid
            default: self = .other(word)
            }
        }
    }

    /// 1, 2, 3 in one puzzle. The highest is the one new rooms play, unless it is withdrawn.
    public let number: Int
    /// The puzzle in the maker's library, and what `POST /games` takes.
    public let puzzleId: String
    public let change: Difference
    /// The revision that was published.
    public let revision: Int
    public let publishedAt: String
    public let withdrawnAt: String?

    public init?(json: JSONValue) {
        guard let o = json.object, let number = o.whole("number"),
            let puzzleId = o.string("puzzleId"), let change = o.string("change"),
            let revision = o.whole("revision"), let publishedAt = o.string("publishedAt")
        else { return nil }
        self.number = number
        self.puzzleId = puzzleId
        self.change = Difference(change)
        self.revision = revision
        self.publishedAt = publishedAt
        withdrawnAt = o.string("withdrawnAt")
    }
}

/// What publishing answers.
public struct PublishedPuzzle: StudioAnswer, Equatable {
    public let edition: Edition
    /// The latest edition is this puzzle already, so none was added.
    public let unchanged: Bool

    public init?(json: JSONValue) {
        guard let o = json.object, let edition = o["edition"].flatMap(Edition.init) else {
            return nil
        }
        self.edition = edition
        unchanged = o.isTrue("unchanged")
    }
}

/// What withdrawing an edition answers.
public struct WithdrawnEdition: StudioAnswer, Equatable {
    public let edition: Edition

    public init?(json: JSONValue) {
        guard let edition = json.object?["edition"].flatMap(Edition.init) else { return nil }
        self.edition = edition
    }
}

/// `GET /studio/puzzles/{id}/editions`, latest first.
public struct EditionList: StudioAnswer, Equatable {
    public let editions: [Edition]

    public init?(json: JSONValue) {
        guard let editions: [Edition] = rows(json.object?["editions"]) else { return nil }
        self.editions = editions
    }
}

// MARK: - Errors

/// The codes these routes add to section 12's.
public enum StudioErrorCode: String, Sendable, CaseIterable {
    case puzzleNotFound = "STUDIO_PUZZLE_NOT_FOUND"
    case versionNotFound = "VERSION_NOT_FOUND"
    case editionNotFound = "EDITION_NOT_FOUND"
    case puzzleExists = "PUZZLE_EXISTS"
    case puzzleDeleted = "PUZZLE_DELETED"
    case versionPublished = "VERSION_PUBLISHED"
    case schemaTooOld = "SCHEMA_TOO_OLD"
    case revisionMismatch = "REVISION_MISMATCH"
    case documentTooLarge = "DOCUMENT_TOO_LARGE"
    case documentInvalid = "DOCUMENT_INVALID"
    case schemaUnknown = "SCHEMA_UNKNOWN"
    case notPublishable = "NOT_PUBLISHABLE"
    case idempotencyKeyReused = "IDEMPOTENCY_KEY_REUSED"
    case limitReached = "LIMIT_REACHED"
    case preconditionRequired = "PRECONDITION_REQUIRED"

    public var httpStatus: Int {
        switch self {
        case .puzzleNotFound, .versionNotFound, .editionNotFound: return 404
        case .puzzleExists, .puzzleDeleted, .versionPublished, .schemaTooOld: return 409
        case .revisionMismatch: return 412
        case .documentTooLarge: return 413
        case .documentInvalid, .schemaUnknown, .notPublishable, .idempotencyKeyReused,
            .limitReached:
            return 422
        case .preconditionRequired: return 428
        }
    }
}

/// What stops a puzzle being published, as the server says it: where, and never a letter. `code` is one of
/// `ProblemCode`'s, or a word this version does not know.
public struct PublishError: Sendable, Equatable {
    public let code: String
    public let squares: [Int]
    public let entries: [Place]

    /// Nil for a code this version does not know, and for `DEGENERATE_GRID`, which `check` counts as
    /// empty squares.
    public var problem: ProblemCode? { ProblemCode(rawValue: code) }

    init?(json: JSONValue) {
        guard let o = json.object, let code = o.string("code") else { return nil }
        self.code = code
        squares = o.list("squares").compactMap { value in
            guard case .number(let number) = value else { return nil }
            return number.whole
        }
        entries = o.list("entries").compactMap(Place.init)
    }
}

/// A Studio route's refusal. What comes after the code is there only with the code it is named under. It
/// does not print: a problem's address can hold an answer's letters (INV-S11). Log `code`.
public struct StudioRefusal: Error, Equatable, Unlogged {
    public let code: StudioErrorCode
    /// `REVISION_MISMATCH`: where the puzzle stands.
    public let revision: Int?
    /// `DOCUMENT_INVALID`: the rules broken and where.
    public let problems: [Violation]
    /// `NOT_PUBLISHABLE`: what to put right first.
    public let errors: [PublishError]
    /// `LIMIT_REACHED`: which limit (`puzzles` or `versions`), and how many it allows.
    public let limit: String?
    public let max: Int?

    /// Nil for a body with no code of these routes: it is section 12's, or nobody's.
    public init?(json: JSONValue) {
        guard let o = json.object,
            let code = o.string("error").flatMap(StudioErrorCode.init)
        else { return nil }
        self.code = code
        revision = o.whole("revision")
        problems = o.list("problems").compactMap { value in
            guard let problem = value.object, let rule = problem.string("rule") else { return nil }
            return Violation(rule: rule, at: problem.string("at") ?? "")
        }
        errors = o.list("errors").compactMap(PublishError.init)
        limit = o.string("limit")
        max = o.whole("max")
    }

    /// The code alone, which is what a log may have.
    public var description: String { "StudioRefusal(\(code.rawValue))" }
}
