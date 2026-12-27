// Asking for a puzzle: what is typed and chosen, whether this person can ask, and what the ask came to.

import CrossyProtocol
import CrossySlop
import Foundation
import Observation

@MainActor
@Observable
final class SlopAskModel {
    var words = "" { didSet { if words != oldValue { refused = nil } } }
    var size = 9
    var level = SlopLevel.medium
    var keepsWords = false
    /// The switch as it is read: on, friends in the waiting room can read the words.
    var showsWords: Bool {
        get { !keepsWords }
        set { keepsWords = !newValue }
    }
    /// The crew that is asked with it, for a new waiting room.
    var crewId: String? { didSet { if crewId != oldValue { refused = nil } } }
    /// What the server said of asking when the screen opened. A hint: the ask itself decides.
    private(set) var asking: SlopAsking?
    private(set) var isOpening = false
    /// Why the last ask came to nothing.
    private(set) var refused: SlopFailure?
    /// Make was pressed with words that cannot be taken.
    private(set) var hasTried = false

    @ObservationIgnored private let send: (AskSlopRequest) async -> SlopFailure?
    @ObservationIgnored private let port: any SlopPort
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void

    /// `send` answers nil when the ask led somewhere.
    init(
        port: any SlopPort, sleep: (@MainActor (Duration) async throws -> Void)? = nil,
        send: @escaping (AskSlopRequest) async -> SlopFailure?
    ) {
        self.port = port
        self.sleep = sleep ?? { try await Task.sleep(for: $0) }
        self.send = send
    }

    /// Starts from the ask of a waiting room, to change its words.
    func start(from ask: SlopAsk) {
        words = ask.words ?? ""
        size = ask.size
        level = ask.level
        keepsWords = ask.wordsPrivate
    }

    func load() async {
        if case .success(let asking) = await port.asking() { self.asking = asking }
    }

    var count: Int { AskedWords.count(words) }
    var isTooLong: Bool { count > AskedWords.most }
    /// Until when they cannot ask for another, while there are none left.
    var fullUntil: String? { failure?.has(.slopDayFull) == true ? failure?.nextAt : nil }

    /// Waits until they can ask again and reads whether they can. Run while the card is on the screen.
    func waitUntilOpen(now: () -> Date = { Date() }) async {
        guard let ms = fullUntil.flatMap(WireTime.milliseconds) else { return }
        let left = max(0, Double(ms) / 1000 - now().timeIntervalSince1970)
        guard (try? await sleep(.seconds(Int(left.rounded(.up)) + 1))) != nil else { return }
        refused = nil
        await load()
    }

    /// At the foot, when one puzzle is left.
    var left: String? { failure == nil ? SlopWords.left(asking) : nil }
    var isVague: Bool { AskedWords.isVague(words) }

    /// The reason that stands over what was typed, if one does.
    private var failure: SlopFailure? { refused ?? SlopWords.hint(asking) }
    var problem: String? {
        if let failure { return SlopWords.whyNot(failure, forCrew: crewId != nil) }
        if isTooLong { return SlopWords.no(.long) }
        guard hasTried, case .no(let no) = AskedWords(words) else { return nil }
        return SlopWords.no(no)
    }
    /// Pressing Make could come to nothing else, so there is nothing to press.
    var isBlocked: Bool {
        guard let failure else { return false }
        switch failure.why {
        case .code(.slopDayFull), .code(.slopClosed), .code(.fullAccountRequired), .notOpen: return true
        default: return false
        }
    }
    var canMake: Bool {
        guard !isBlocked, case .words = AskedWords(words) else { return false }
        return true
    }

    /// Whether a line break in the field is the Return key, which asks, or came with pasted words, which must
    /// not: a puzzle cannot be asked for by mistake. Return corrects the last word as it is pressed, so that
    /// word may differ and no other.
    static func isReturn(from was: String, to now: String) -> Bool {
        guard now.last?.isNewline == true, !now.dropLast().contains(where: \.isNewline) else { return false }
        let (before, after) = (was.split(separator: " "), now.dropLast().split(separator: " "))
        return !before.isEmpty && before.count == after.count && before.dropLast() == after.dropLast()
    }

    /// Add a word and leave room for the next.
    func add(_ word: String) {
        guard case .words(let words) = AskedWords(words) else { return }
        self.words = "\(words) \(word) "
    }

    /// Whether the words can be taken. Says why from here on, when they cannot.
    func takesWords() -> Bool {
        hasTried = true
        if case .words = AskedWords(words) { return true }
        return false
    }

    func make() async { await make { nil } }

    /// `first` runs before Slop is asked, and answers why Slop cannot be, or nil.
    func make(after first: () async -> SlopFailure?) async {
        hasTried = true
        guard !isOpening, !isBlocked, case .words(let words) = AskedWords(words) else { return }
        isOpening = true
        refused = nil
        defer { isOpening = false }
        if let failure = await first() {
            refused = failure
            return
        }
        refused = await send(AskSlopRequest(words: words, size: size, level: level, keepsWords: keepsWords, crewId: crewId))
    }
}
