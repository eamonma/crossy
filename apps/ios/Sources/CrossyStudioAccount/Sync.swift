// One puzzle and its account copy (design/studio/ARCHITECTURE.md, section 4.3): what to send, when, and
// what to do with the answer. Pure, and the twin of apps/web/src/studio/account/sync.ts. The clock, the
// merge and every answer are passed in, and what to do comes back as a list; `RunningSync` does it. Three
// documents decide everything: the last one the account confirmed (`base`), the one on this phone
// (`working`), and the one sent and not answered yet (`sent`).
import CrossyStudio

/// Send after this much quiet, or this long after the first change while they keep coming.
let quietTime = 2_000
let longestWait = 10_000
private let firstRetry = 2_000
private let lastRetry = 60_000

/// How long to wait after this many failures in a row, or as long as the account asked for.
func waitAfter(failures: Int, asked: Int?) -> Int {
    max(min(firstRetry << min(failures, 10), lastRetry), asked ?? 0)
}

/// One call to the account. At most one is out at a time.
enum Call: Equatable {
    case save(Sent)
    case open(known: Int?)
    case restore
}

enum SyncEvent {
    /// The maker changed the document.
    case edited(StudioDocument)
    /// The time `dueAt` named has come.
    case tick
    /// See whether another device changed it.
    case look
    /// Do not wait any longer: back online, signed in again, or asked to.
    case now
    /// The maker wants a puzzle that another device deleted back.
    case restore
    case answered(AccountAnswer)
}

/// In order.
enum Effect: Equatable {
    /// This document has changes from another device in it: it is the working copy now.
    case show(StudioDocument)
    /// Write `record` down before doing what follows.
    case keep
    case ask(Call)
    /// Two devices clashed, and the other copy is now kept as a version.
    case clashed
    /// The puzzle is on this phone only from now on.
    case forget
}

struct SyncState {
    enum Stopped: Equatable {
        case deleted
        case gone
        case tooNew
        case notSignedIn
        case refused(Refusal)

        /// Signing in, or another document, can end these. The others need more than time.
        var mayGoOn: Bool {
            switch self {
            case .notSignedIn, .refused: return true
            case .deleted, .gone, .tooNew: return false
            }
        }
        var isRefused: Bool {
            if case .refused = self { return true }
            return false
        }
    }

    private(set) var base: Held?
    private(set) var sent: Sent?
    private(set) var working: StudioDocument
    /// A call is out.
    private(set) var isAsking = false
    /// When to send what is not sent. Nil: nothing is waiting to be.
    private(set) var due: Int?
    /// The first change since the last send.
    private var changedAt: Int?
    /// After a failure, nothing is asked before this.
    private var notBefore = 0
    private var failures = 0
    private(set) var stopped: Stopped?
    /// Restore was pressed while something else was being asked.
    private var isRestoring = false

    init(_ record: SyncRecord, _ working: StudioDocument, now: Int) {
        base = record.base
        sent = record.sent
        self.working = working
        settle(now)
    }

    var record: SyncRecord { SyncRecord(base: base, sent: sent) }
    /// The account has everything there is here.
    var isAllSaved: Bool { base != nil && sent == nil && due == nil && stopped == nil }

    var status: SyncStatus {
        switch stopped {
        case .deleted: return .deleted
        case .gone: return .gone
        case .tooNew: return .tooNew
        case .notSignedIn: return .notSignedIn
        case .refused(let why): return .refused(why)
        case nil: break
        }
        if isAllSaved { return .saved }
        return failures > 0 ? .offline : .saving
    }

    /// When to send a `tick`. Nil: an event or an answer comes first.
    var dueAt: Int? {
        if isAsking || stopped != nil { return nil }
        if sent != nil { return notBefore }
        return due.map { max($0, notBefore) }
    }

    /// Is there anything here the account lacks? If so it is due now.
    private mutating func settle(_ now: Int) {
        guard let held = base, held.document == working else {
            due = now
            return
        }
        due = nil
        changedAt = nil
    }

    // MARK: Asking

    private mutating func ask(_ call: Call) -> [Effect] {
        isAsking = true
        return [.ask(call)]
    }

    /// Remember the document as sent, then send it.
    private mutating func send(from: Int?, keepPrevious: Bool = false) -> [Effect] {
        let sent = Sent(document: working, from: from, keepPrevious: keepPrevious)
        self.sent = sent
        due = nil
        changedAt = nil
        return [.keep] + ask(.save(sent))
    }

    /// Send what is due, if anything is. A document already sent goes again as it was: the account may
    /// have it, and another in its place would then clash with the maker's own work.
    private mutating func advance(_ now: Int) -> [Effect] {
        guard let due = dueAt, now >= due else { return [] }
        if let sent { return ask(.save(sent)) }
        settle(now)
        return self.due == nil ? [.keep] : send(from: base?.revision)
    }

    /// These, then whatever is due. One `keep` writes down all of it.
    private mutating func then(_ first: [Effect], _ now: Int) -> [Effect] {
        let effects = advance(now)
        return first + effects.filter { $0 != .keep || !first.contains(.keep) }
    }

    // MARK: Answers

    /// The account has what was sent.
    private mutating func landed(_ sent: Sent, _ revision: Int, _ now: Int) -> [Effect] {
        base = Held(revision: revision, document: sent.document)
        self.sent = nil
        // Changes made while a save was out keep their own time to go.
        if changedAt == nil { settle(now) }
        return then(sent.keepPrevious ? [.keep, .clashed] : [.keep], now)
    }

    /// Another device's copy, or this one's own.
    private mutating func meet(_ theirs: Held, _ now: Int, _ merge: Merge) -> [Effect] {
        let there = theirs.document
        if let sent, there == sent.document { return landed(sent, theirs.revision, now) }
        sent = nil
        if working == there { return take(working, theirs, now) }
        if let base {
            if working == base.document { return take(there, theirs, now) }
            if there == base.document { return take(working, theirs, now) }
            if case .merged(let document) = merge(base.document, working, there) {
                return take(document, theirs, now)
            }
        }
        // A clash, or no copy that both started from. `base` stays as it is until this lands, so a third
        // save in between is judged from the same start.
        return send(from: theirs.revision, keepPrevious: true)
    }

    /// Go on with this document, from the account's copy.
    private mutating func take(
        _ document: StudioDocument, _ theirs: Held, _ now: Int
    ) -> [Effect] {
        let isNews = document != working
        base = theirs
        working = document
        settle(now)
        return then(isNews ? [.show(document), .keep] : [.keep], now)
    }

    private mutating func answered(
        _ answer: AccountAnswer, _ now: Int, _ merge: Merge
    ) -> [Effect] {
        let failed = failures
        let wasRestoring = isRestoring
        isAsking = false
        failures = 0
        notBefore = 0
        isRestoring = false
        switch answer {
        case .none(.offline(let retryAfter)):
            failures = failed + 1
            notBefore = now + waitAfter(failures: failed, asked: retryAfter)
            return []
        case .saved(let revision):
            guard let sent else { return advance(now) }
            return landed(sent, revision, now)
        case .changedElsewhere: return ask(.open(known: nil))
        case .opened(let held, _, _):
            stopped = nil
            return meet(held, now, merge)
        case .unchanged:
            stopped = nil
            return advance(now)
        case .restored:
            stopped = nil
            return ask(.open(known: base?.revision))
        case .gone:
            // Never made again from here. The account itself may have been deleted, and would then have
            // work in it that its maker wanted gone.
            stopped = .gone
            return [.forget]
        case .refused(let why):
            sent = nil
            // What was typed since may be a document it takes.
            if changedAt != nil { return advance(now) }
            due = nil
            stopped = .refused(why)
            return []
        case .deleted:
            if wasRestoring { return ask(.restore) }
            stopped = .deleted
            return []
        case .tooNew:
            stopped = .tooNew
            return []
        case .none(.notSignedIn):
            stopped = .notSignedIn
            return []
        case .removed: return []
        }
    }

    // MARK: Events

    mutating func step(_ event: SyncEvent, now: Int, merge: Merge) -> [Effect] {
        switch event {
        case .edited(let document):
            if document == working { return [] }
            working = document
            let first = changedAt ?? now
            changedAt = first
            // A puzzle the account has never had goes at once: until then only this phone has it.
            let isNew = base == nil && sent == nil && stopped == nil
            due = isNew ? due ?? now : min(now + quietTime, first + longestWait)
            // The next document may be one the account takes.
            if stopped?.isRefused == true { stopped = nil }
            return []
        case .tick: return advance(now)
        case .look:
            guard !isAsking, let base, sent == nil, now >= notBefore,
                stopped == nil || stopped == .deleted
            else { return [] }
            return ask(.open(known: base.revision))
        case .now:
            if stopped?.mayGoOn == false { return [] }
            stopped = nil
            notBefore = 0
            if sent == nil { settle(now) }
            return advance(now)
        case .restore:
            guard stopped == .deleted else { return [] }
            if isAsking {
                isRestoring = true
                return []
            }
            return ask(.restore)
        case .answered(let answer): return answered(answer, now, merge)
        }
    }
}
