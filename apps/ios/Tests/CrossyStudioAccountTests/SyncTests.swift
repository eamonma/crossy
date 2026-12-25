import CrossyStudio
import XCTest

@testable import CrossyStudioAccount

// One puzzle and its account copy, step by step, as design/studio/ARCHITECTURE.md section 4.3 tells it. No
// clock, network or storage: events go in and what to do comes out. Every case of
// apps/web/src/studio/account/sync.test.ts, in its order and under its name.

private let base = drawn("...")
private let nothing = SyncRecord()
private func at(_ revision: Int, _ document: StudioDocument) -> SyncRecord {
    SyncRecord(base: Held(revision: revision, document: document))
}
private func opened(_ revision: Int, _ row: String) -> SyncEvent {
    .answered(
        .opened(Held(revision: revision, document: drawn(row)), savedAt: 0, createdAt: 0))
}
private func saved(_ revision: Int) -> SyncEvent { .answered(.saved(revision: revision)) }
private let offline = SyncEvent.answered(.none(.offline()))

/// A puzzle being synced, with the documents drawn.
@MainActor
private final class Puzzle {
    private var now = 0
    private var state: SyncState
    private let merge: Merge

    init(_ record: SyncRecord, _ row: String, _ merge: @escaping Merge = alwaysClash) {
        state = SyncState(record, drawn(row), now: 0)
        self.merge = merge
    }

    @discardableResult
    func put(_ event: SyncEvent) -> [String] {
        state.step(event, now: now, merge: merge).map(told)
    }
    /// Go on by this long, and do what is due.
    @discardableResult
    func wait(_ ms: Int) -> [String] {
        now += ms
        return put(.tick)
    }
    func type(_ row: String) { put(.edited(drawn(row))) }
    var due: Int? { state.dueAt }
    var record: SyncRecord { state.record }
    var status: SyncStatus { state.status }

    private func told(_ effect: Effect) -> String {
        switch effect {
        case .keep: return "keep"
        case .clashed: return "clashed"
        case .forget: return "forget"
        case .show(let document): return "show \(drawing(document)[0])"
        case .ask(.open(let known)):
            return "open unless \(known.map(String.init) ?? "null")"
        case .ask(.restore): return "restore"
        case .ask(.save(let sent)):
            let from = sent.from.map(String.init) ?? "null"
            let keeping = sent.keepPrevious ? ", keeping it" : ""
            return "save \(drawing(sent.document)[0]) over \(from)\(keeping)"
        }
    }
}

@MainActor
final class SyncTests: XCTestCase {
    // MARK: saving a puzzle in the account

    func test_createsANewPuzzleAtOnce() {
        let p = Puzzle(nothing, "C..")
        XCTAssertEqual(p.wait(0), ["keep", "save C.. over null"])
        XCTAssertEqual(p.put(saved(1)), ["keep"])
        XCTAssertEqual(p.record, at(1, drawn("C..")))
        XCTAssertEqual(p.status, .saved)
    }

    func test_doesNotMakeAFirstSaveWaitForTheMakerToStopTyping() {
        let p = Puzzle(nothing, "C..")
        p.type("CA.")
        XCTAssertEqual(p.wait(0), ["keep", "save CA. over null"])
    }

    func test_waitsOnceAFirstSaveWasRefused_soTypingDoesNotAskAtEveryLetter() {
        let p = Puzzle(nothing, "C..")
        p.wait(0)
        p.put(.answered(.refused(.tooMany)))
        XCTAssertEqual(p.status, .refused(.tooMany))
        p.type("CA.")
        p.type("CAT")
        XCTAssertEqual(p.wait(quietTime - 1), [])
        XCTAssertEqual(p.wait(1), ["keep", "save CAT over null"])
    }

    func test_doesNotLookForAPuzzleTheAccountWasNeverGiven() {
        let p = Puzzle(nothing, "C..")
        XCTAssertEqual(p.put(.look), [])
        XCTAssertEqual(p.wait(0), ["keep", "save C.. over null"])
    }

    func test_sendsTwoSecondsAfterTheLastChange_andAtLeastEveryTenWhileTheyKeepComing() {
        let p = Puzzle(at(3, base), "...")
        p.type("C..")
        XCTAssertEqual(p.status, .saving)
        XCTAssertEqual(p.wait(quietTime - 1), [])
        p.type("CA.")
        XCTAssertEqual(p.wait(quietTime - 1), [])
        XCTAssertEqual(p.wait(1), ["keep", "save CA. over 3"])
        p.put(saved(4))

        var sent: [String] = []
        var waited = 0
        var i = 0
        while sent.isEmpty {
            p.type(i % 2 == 0 ? "CAT" : "CAB")
            sent = p.wait(1000)
            waited += 1000
            i += 1
        }
        XCTAssertEqual(waited, longestWait)
    }

    func test_sendsNothingForAChangeThatWasTakenBack() {
        let p = Puzzle(at(3, base), "...")
        p.type("C..")
        p.type("...")
        XCTAssertEqual(p.wait(longestWait), ["keep"])
        XCTAssertEqual(p.status, .saved)
        XCTAssertNil(p.due)
    }

    func test_sendsWhatWasTypedWhileASaveWasOnItsWay() {
        let p = Puzzle(at(3, base), "C..")
        XCTAssertEqual(p.wait(0), ["keep", "save C.. over 3"])
        p.type("CA.")
        XCTAssertEqual(p.wait(longestWait), [])
        XCTAssertEqual(p.put(saved(4)), ["keep", "save CA. over 4"])
    }

    func test_remembersWhatItSentBeforeSending_andSendsThatAgainUntilItHears_INVS6() {
        let p = Puzzle(at(3, base), "C..")
        p.wait(0)
        XCTAssertEqual(
            p.record.sent, Sent(document: drawn("C.."), from: 3, keepPrevious: false))
        p.type("CA.")
        XCTAssertEqual(p.put(offline), [])
        XCTAssertEqual(p.status, .offline)
        XCTAssertEqual(p.wait(p.due!), ["save C.. over 3"])
        XCTAssertEqual(p.put(saved(4)), ["keep", "save CA. over 4"])
    }

    func test_takesUpASaveThatAClosedAppNeverHeardAbout_INVS6() {
        let sent = Sent(document: drawn("C.."), from: 3, keepPrevious: false)
        let p = Puzzle(SyncRecord(base: Held(revision: 3, document: base), sent: sent), "CA.")
        XCTAssertEqual(p.wait(0), ["save C.. over 3"])
        // It had landed: the account has it as revision 4 and says so again.
        XCTAssertEqual(p.put(saved(4)), ["keep", "save CA. over 4"])
    }

    func test_waitsLongerAfterEachFailure_asLongAsTheAccountAsks_andNotOnceBackOnline() {
        let p = Puzzle(at(3, base), "C..")
        p.wait(0)
        var waits: [Int] = []
        var now = 0
        for _ in 0..<8 {
            p.put(offline)
            let next = p.due! - now
            now += next
            waits.append(next)
            XCTAssertEqual(p.wait(next), ["save C.. over 3"])
        }
        XCTAssertEqual(waits, waits.sorted())
        XCTAssertLessThanOrEqual(waits.last!, 60_000)
        p.put(.answered(.none(.offline(retryAfter: 90_000))))
        XCTAssertEqual(p.due! - now, 90_000)
        XCTAssertEqual(p.put(.now), ["save C.. over 3"])
    }

    // MARK: a puzzle changed on another device

    func test_showsTheOtherDevicesChangesWhenThereAreNoneHere() {
        let p = Puzzle(at(3, base), "...")
        XCTAssertEqual(p.put(.look), ["open unless 3"])
        XCTAssertEqual(p.put(opened(4, "D..")), ["show D..", "keep"])
        XCTAssertEqual(p.record, at(4, drawn("D..")))
        XCTAssertEqual(p.put(.look), ["open unless 4"])
        XCTAssertEqual(p.put(.answered(.unchanged)), [])
        XCTAssertEqual(p.status, .saved)
    }

    func test_mergesWhenItCan_showsIt_andSavesTheResult_INVS6() {
        var asked: [[String]] = []
        let p = Puzzle(at(3, base), "C..") { base, mine, theirs in
            asked.append([base, mine, theirs].map { drawing($0)[0] })
            return .merged(drawn("C.D"))
        }
        p.wait(0)
        XCTAssertEqual(p.put(.answered(.changedElsewhere)), ["open unless null"])
        XCTAssertEqual(p.put(opened(4, "..D")), ["show C.D", "keep", "save C.D over 4"])
        XCTAssertEqual(asked, [["...", "C..", "..D"]])
        XCTAssertEqual(p.put(saved(5)), ["keep"])
    }

    func test_aClashKeepsWhatIsHere_andTheOtherCopyAsAVersion_INVS6() {
        let p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.put(.answered(.changedElsewhere))
        XCTAssertEqual(p.put(opened(4, "D..")), ["keep", "save C.. over 4, keeping it"])
        XCTAssertEqual(p.put(saved(5)), ["keep", "clashed"])
        XCTAssertEqual(p.record, at(5, drawn("C..")))
    }

    func test_aClashThatIsOvertakenIsJudgedAgainFromTheSameStart_INVS6() {
        var asked: [[String]] = []
        let p = Puzzle(at(3, base), "C..") { base, mine, theirs in
            asked.append([base, mine, theirs].map { drawing($0)[0] })
            return .clash
        }
        p.wait(0)
        p.put(.answered(.changedElsewhere))
        p.put(opened(4, "D.."))
        p.put(.answered(.changedElsewhere))
        XCTAssertEqual(p.put(opened(5, "E..")), ["keep", "save C.. over 5, keeping it"])
        XCTAssertEqual(asked.last, ["...", "C..", "E.."])
    }

    func test_findsItsOwnSaveThere_andGoesOnFromIt() {
        let p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.type("CA.")
        p.put(.answered(.changedElsewhere))
        XCTAssertEqual(p.put(opened(4, "C..")), ["keep"])
        XCTAssertEqual(p.wait(quietTime), ["keep", "save CA. over 4"])
    }

    func test_withNoCopyBothDevicesStartedFrom_keepsBoth_INVS6() {
        // Created, never heard, and changed elsewhere since. What was created is not known for sure.
        let p = Puzzle(nothing, "C..")
        p.wait(0)
        p.put(.answered(.changedElsewhere))
        XCTAssertEqual(p.put(opened(2, "D..")), ["keep", "save C.. over 2, keeping it"])
    }

    // MARK: when the account will not take a save

    func test_aPuzzleDeletedElsewhereKeepsItsCopyHere_andRestoringItSendsTheRest_INVS6() {
        let p = Puzzle(at(3, base), "C..")
        p.wait(0)
        XCTAssertEqual(p.put(.answered(.deleted)), [])
        XCTAssertEqual(p.status, .deleted)
        p.type("CA.")
        XCTAssertEqual(p.wait(longestWait), [])
        XCTAssertEqual(p.put(.restore), ["restore"])
        XCTAssertEqual(p.put(.answered(.restored)), ["open unless 3"])
        XCTAssertEqual(p.put(.answered(.unchanged)), ["save C.. over 3"])
        XCTAssertEqual(p.put(saved(4)), ["keep", "save CA. over 4"])
    }

    func test_neverMakesAPuzzleAgainThatTheAccountNoLongerHas_whateverWasAsked() {
        let asks: [(Puzzle) -> Void] = [
            { $0.put(.look) },
            {
                $0.type("C..")
                $0.wait(quietTime)
            },
            {
                $0.put(.look)
                $0.put(.answered(.deleted))
                $0.put(.restore)
            },
        ]
        for ask in asks {
            let p = Puzzle(at(3, base), "...")
            ask(p)
            XCTAssertEqual(p.put(.answered(.gone)), ["forget"])
            XCTAssertEqual(p.status, .gone)
            p.type("CA.")
            XCTAssertEqual(p.wait(longestWait), [])
            for event in [SyncEvent.now, .look, .restore] { XCTAssertEqual(p.put(event), []) }
        }
    }

    func test_doesNotLoseAPressOfRestoreMadeWhileItWasAskingAfterThePuzzle() {
        let p = Puzzle(at(3, base), "...")
        p.put(.look)
        p.put(.answered(.deleted))
        p.put(.look)
        XCTAssertEqual(p.put(.restore), [])
        XCTAssertEqual(p.put(.answered(.deleted)), ["restore"])
        p.put(.answered(.restored))
        p.put(.answered(.unchanged))
        XCTAssertEqual(p.status, .saved)
        // It was for that time only.
        p.put(.look)
        XCTAssertEqual(p.put(.answered(.deleted)), [])
    }

    func test_noticesWhenAnotherDeviceBringsThePuzzleBack() {
        let p = Puzzle(at(3, base), "...")
        p.put(.look)
        p.put(.answered(.deleted))
        XCTAssertEqual(p.put(.look), ["open unless 3"])
        p.put(.answered(.unchanged))
        XCTAssertEqual(p.status, .saved)
    }

    func test_waitsForASignIn_thenSendsTheSameDocument() {
        let p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.put(.answered(.none(.notSignedIn)))
        XCTAssertEqual(p.status, .notSignedIn)
        XCTAssertEqual(p.wait(longestWait), [])
        XCTAssertEqual(p.put(.now), ["save C.. over 3"])
    }

    func test_stopsForANewerApp_whateverIsAskedOfIt_INVS9() {
        let p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.put(.answered(.tooNew))
        p.type("CA.")
        XCTAssertEqual(p.put(.now), [])
        XCTAssertEqual(p.put(.look), [])
        XCTAssertEqual(p.status, .tooNew)
    }

    func test_doesNotRepeatADocumentThatWasRefused_andTriesTheNextOne() {
        let p = Puzzle(at(3, base), "C..")
        p.wait(0)
        p.put(.answered(.refused(.tooLarge)))
        XCTAssertEqual(p.status, .refused(.tooLarge))
        XCTAssertNil(p.due)
        p.type("CA.")
        XCTAssertEqual(p.wait(quietTime), ["keep", "save CA. over 3"])
    }
}
