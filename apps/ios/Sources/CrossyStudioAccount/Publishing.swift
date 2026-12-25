// Publishing a puzzle and starting rooms on it (design/studio/ARCHITECTURE.md, section 5), in the Studio's
// own terms: no route, status code or header. The twin of apps/web/src/studio/contracts/publishing.ts and
// publishing/view.ts.
import CrossyStudio
import Foundation

/// One published copy. It never changes but to be withdrawn.
public struct PublishedEdition: Sendable, Equatable {
    /// 1, 2, 3 in one puzzle. The highest is the one new rooms play, unless it is withdrawn.
    public let number: Int
    /// What a room is started on. Two editions with the same content share one.
    public let puzzleId: String
    /// The account's revision that was published.
    public let revision: Int
    public let publishedAt: Int
    public let withdrawnAt: Int?

    public init(number: Int, puzzleId: String, revision: Int, publishedAt: Int, withdrawnAt: Int?) {
        self.number = number
        self.puzzleId = puzzleId
        self.revision = revision
        self.publishedAt = publishedAt
        self.withdrawnAt = withdrawnAt
    }
}

public struct Room: Sendable, Equatable {
    public let gameId: String
    /// Lets another person in, on the end of the room's link.
    public let code: String

    public init(gameId: String, code: String) {
        self.gameId = gameId
        self.code = code
    }
}

public enum PublishAnswer: Sendable, Equatable {
    /// `unchanged`: the latest edition was this puzzle already, so none was added.
    case published(PublishedEdition, unchanged: Bool)
    /// The account holds a later revision. Nothing was published.
    case movedOn
    /// The account found errors in what it holds.
    case notReady
    /// Too many in the last hour. Nothing was published.
    case tooOften
    /// The maker may not publish a first edition.
    case notAllowed
    case tooNew
    /// The puzzle is in the account's trash.
    case deleted
    /// The account no longer has it.
    case gone
}

public enum EditionsAnswer: Sendable, Equatable {
    case listed([PublishedEdition])
    case deleted
    case gone
}

public enum WithdrawAnswer: Sendable, Equatable {
    case withdrawn(PublishedEdition)
    case deleted
    case gone
}

/// For one maker. Every call answers, in a bounded time, and never throws.
@MainActor
public protocol PublishingPort: Sendable {
    /// Publish what the account holds at `revision`. `key` stands for one press of the button: the same
    /// key again answers with the edition it made, so a press whose answer was lost is asked again.
    func publish(_ id: String, revision: Int, key: UUID) async -> Result<PublishAnswer, NoAnswer>
    /// Latest first, withdrawn ones too. A puzzle in the trash still has them.
    func editions(_ id: String) async -> Result<EditionsAnswer, NoAnswer>
    /// Can be asked again: a withdrawn edition stays withdrawn.
    func withdraw(_ id: String, number: Int) async -> Result<WithdrawAnswer, NoAnswer>
    /// The puzzle as it was when `revision` was published. Nil: it was not kept.
    func published(_ id: String, revision: Int) async -> Result<StudioDocument?, NoAnswer>
    /// Nil: none can be started, since the edition was withdrawn or replaced. Not to be asked again after
    /// a lost answer: that could make two. Look with `room` first.
    func startRoom(_ puzzleId: String) async -> Result<Room?, NoAnswer>
    /// The newest room the maker has going on this edition's puzzle.
    func room(_ puzzleId: String) async -> Result<Room?, NoAnswer>
}

extension PublishingPort {
    /// Take back what people can start a room on, before the puzzle is deleted. False: the account could
    /// not be asked.
    public func withdrawLatest(_ id: String) async -> Bool {
        switch await editions(id) {
        case .success(.gone): return true
        case .success(.listed(let editions)):
            guard let latest = editions.first, latest.withdrawnAt == nil else { return true }
            switch await withdraw(id, number: latest.number) {
            case .success(.withdrawn), .success(.gone): return true
            default: return false
            }
        default: return false
        }
    }
}

// MARK: - What Publish has to say

/// Why this puzzle cannot be published from here, whoever presses.
public enum Hurdle: Sendable, Equatable {
    case signedOut
    /// Signed in, without the Studio's feature.
    case notAllowed
    /// Not in the account, or not any more. Its maker can save it there.
    case here
    /// In the account's trash. Its maker can restore it.
    case deleted
    case offline
    case signInAgain
    /// A newer app is needed.
    case newer
    case refused
}

/// Why the last thing asked for did not happen.
public enum PublishStop: Sendable, Equatable {
    case hurdle(Hurdle)
    /// Another device's changes met this phone's. The maker looks before they publish.
    case clash
    /// The puzzle changed before the account had it.
    case movedOn
    case notReady
    case tooOften
    /// No room was started.
    case noRoom
}

public enum PublishStep: Sendable, Equatable {
    case saving
    /// Asked, and not answered.
    case sent
}

public enum RoomState: Sendable, Equatable {
    /// Nobody has asked yet, or the asking is under way.
    case looking
    case none
    case starting
    case open(Room)
}

public enum PublishView: Sendable, Equatable {
    case unknown
    case notReady([Problem])
    case cannot(Hurdle)
    case ready
    case busy(PublishStep)
    case published(PublishedEdition)
    /// Published, and not what is here now. The problems stop the changes being published.
    case changed(PublishedEdition, [Problem])
    case withdrawn(PublishedEdition, [Problem])
}

/// `editions` nil: not known yet. `print`: `printOf` what people solve now, nil when that is not known.
/// `here`: `printOf` the puzzle on screen.
func viewOf(
    editions: [PublishedEdition]?, publishing: PublishStep?, print: String?,
    errors: [Problem], here: String?, hurdle: Hurdle?
) -> PublishView {
    if let publishing { return .busy(publishing) }
    if let latest = editions?.first {
        if latest.withdrawnAt != nil { return .withdrawn(latest, errors) }
        return print == nil || print == here ? .published(latest) : .changed(latest, errors)
    }
    if !errors.isEmpty { return .notReady(errors) }
    if let hurdle { return .cannot(hurdle) }
    return editions == nil ? .unknown : .ready
}
