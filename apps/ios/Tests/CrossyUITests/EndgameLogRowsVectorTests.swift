import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The Swift reader for vectors/endgame/log-rows.json (its README, "The log's rows"): every case
// runs through the rows iOS builds from the two route bodies (`EndgameWire` reads them, then
// `EndgameRows.logRows`), and the keys and fingerprint must be the vector's. A position in a
// finished room is an index into these rows, so every device builds the same ones.
//
// `given.says` is a stand-in for this build's catalog: a pick whose slot it leaves out is made
// unsayable here by giving its sentences keys no catalog has. It never changes `then`.

final class EndgameLogRowsVectorTests: XCTestCase {
    private static let vector: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/endgame/log-rows.json")

    struct Case {
        let name: String
        let keystrokes: EndgameKeystrokes
        let picks: [EndgamePick]
        let says: Set<String>
        let rows: [String]
        let fingerprint: String
    }

    static func cases() throws -> [Case] {
        let data = try Data(contentsOf: vector)
        let raw = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [[String: Any]])
        return try raw.map { entry in
            let name = try XCTUnwrap(entry["name"] as? String)
            let given = try XCTUnwrap(entry["given"] as? [String: Any], name)
            let then = try XCTUnwrap(entry["then"] as? [String: Any], name)
            let keystrokes = try XCTUnwrap(
                EndgameWire.readKeystrokes(
                    JSONSerialization.data(withJSONObject: XCTUnwrap(given["keystrokes"], name))),
                "\(name): the keystrokes body does not read")
            let picks = try XCTUnwrap(
                EndgameWire.readPicks(
                    JSONSerialization.data(withJSONObject: XCTUnwrap(given["picks"], name))),
                "\(name): the picks body does not read")
            let sent = try XCTUnwrap((given["picks"] as? [String: Any])?["picks"] as? [Any], name)
            XCTAssertEqual(picks.count, sent.count, "\(name): the reader dropped a pick")
            return Case(
                name: name, keystrokes: keystrokes, picks: picks,
                says: Set(try XCTUnwrap(given["says"] as? [String], name)),
                rows: try XCTUnwrap(then["rows"] as? [String], name),
                fingerprint: try XCTUnwrap(then["fingerprint"] as? String, name))
        }
    }

    /// The picks as this case's build holds them: a slot it cannot say has keys no catalog has.
    static func asBuilt(_ c: Case) -> [EndgamePick] {
        c.picks.map { p in
            guard !c.says.contains(p.slot) else { return p }
            return EndgamePick(
                slot: p.slot, kind: p.kind, atSeconds: p.atSeconds,
                playFromSeconds: p.playFromSeconds, cells: p.cells,
                sentences: p.sentences.map {
                    EndgameSentence(key: "unknownToThisBuild.\($0.key)", args: $0.args)
                })
        }
    }

    static func logRows(_ c: Case) -> [EndgameRow] {
        EndgameRows.logRows(
            log: EndgamePlayLog(c.keystrokes), finished: c.keystrokes.rows, picks: asBuilt(c),
            words: [], nameOf: { _ in nil })
    }

    func test_everyCase_rowsAndFingerprintAreTheVectors() throws {
        let cases = try Self.cases()
        XCTAssertGreaterThanOrEqual(cases.count, 15)
        for c in cases {
            let keys = EndgameRows.keys(Self.logRows(c))
            XCTAssertEqual(keys, c.rows, c.name)
            XCTAssertEqual(EndgameRows.fingerprint(keys), c.fingerprint, c.name)
        }
    }

    /// Every pick the server sent keeps a row, whether or not this build can say it; one it
    /// cannot say is a row with no sentence.
    func test_everyCase_everyPickSentIsOneRow_andAnUnsaidOneHasNoSentence() throws {
        for c in try Self.cases() {
            let rows = Self.logRows(c)
            let picks = rows.compactMap(\.rendered)
            XCTAssertEqual(picks.map(\.pick.slot), c.picks.map(\.slot), c.name)
            for p in picks where !c.says.contains(p.pick.slot) {
                XCTAssertFalse(p.says, "\(c.name): \(p.pick.slot)")
                XCTAssertEqual(p.text, "", "\(c.name): \(p.pick.slot)")
                XCTAssertEqual(p.parts, [], "\(c.name): \(p.pick.slot)")
            }
        }
    }

    /// The fingerprint's arithmetic, worked by hand in the vector's own case.
    func test_fingerprint_isFnv1aOverTheJoinedKeys_eightHexDigits() {
        XCTAssertEqual(EndgameRows.fingerprint(["e:0"]), "1-3f4a163a")
        XCTAssertEqual(EndgameRows.fingerprint(["w:1", "e:28100"]), "2-000a481b")
        XCTAssertEqual(EndgameRows.fingerprint([]), "0-811c9dc5")
    }

    /// Seconds to whole milliseconds: round, never truncate, never a ceiling.
    func test_millis_rounds() {
        XCTAssertEqual(EndgameRows.millis(1.005), 1005)
        XCTAssertEqual(EndgameRows.millis(2.007), 2007)
        XCTAssertEqual(EndgameRows.millis(12.4), 12400)
        XCTAssertEqual(EndgameRows.millis(0), 0)
        XCTAssertEqual(EndgameRows.millis(9), 9000)
    }
}

// A pick this build cannot say keeps its row and plays quiet: its squares lit, no words, no
// caption, no placeholder.

final class EndgameUnsaidPickTests: XCTestCase {
    struct Built {
        let fixture: EndgameFixture
        let log: EndgamePlayLog
        let unsaid: EndgamePick
        let rows: [EndgameRow]
    }

    /// The seven-person room with one middle pick in keys this build has never heard of.
    static func build(_ which: (EndgameFixture) -> Int = { $0.picks.count / 2 }) -> Built {
        let fixture = EndgameFixtures.room("seven")
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let i = which(fixture)
        let p = fixture.picks[i]
        let unsaid = EndgamePick(
            slot: p.slot, kind: p.kind, atSeconds: p.atSeconds, playFromSeconds: p.playFromSeconds,
            cells: p.cells,
            sentences: p.sentences.map { EndgameSentence(key: "eclipse.\($0.key)", args: $0.args) })
        var picks = fixture.picks
        picks[i] = unsaid
        let log = EndgamePlayLog(fixture.keystrokes)
        let rows = EndgameRows.told(
            log: log, finished: fixture.keystrokes.rows, picks: picks, words: fixture.words
        ) { names[$0] }
        return Built(fixture: fixture, log: log, unsaid: unsaid, rows: rows)
    }

    func test_tellAll_keepsEveryPickInTheOrderSent_anUnsaidOneSilent() {
        let good = EndgameSentence(
            key: "silence.gap", args: ["span": .object(["duration": .number(245)])])
        func pick(_ slot: String, _ sentences: [EndgameSentence]) -> EndgamePick {
            EndgamePick(
                slot: slot, kind: "x", atSeconds: 1, playFromSeconds: 0, cells: [3, 4],
                sentences: sentences)
        }
        let picks = [
            pick("a", [good]), pick("b", [EndgameSentence(key: "nope", args: [:])]), pick("c", []),
        ]
        let told = EndgameSentences.tellAll(picks) { _ in nil }
        XCTAssertEqual(told.map(\.pick), picks)
        XCTAssertEqual(told.map(\.says), [true, false, false])
        XCTAssertEqual(told[0].text, "Nobody typed for 4:05.")
        for silent in told.dropFirst() {
            XCTAssertEqual(silent.parts, [])
            XCTAssertEqual(silent.text, "")
            XCTAssertEqual(silent.clues, [])
        }
        // Everywhere but the play, a pick it cannot say is dropped as before.
        XCTAssertEqual(EndgameSentences.renderAll(picks) { _ in nil }.map(\.pick), [picks[0]])
    }

    func test_anUnsaidPickKeepsItsRow_atItsMoment_lightingItsSquares() throws {
        let b = Self.build()
        XCTAssertEqual(b.rows.filter(\.isPick).count, b.fixture.picks.count)
        let i = try XCTUnwrap(b.rows.firstIndex { $0.rendered?.pick == b.unsaid })
        XCTAssertEqual(b.rows[i].t, b.unsaid.atSeconds)
        XCTAssertEqual(b.rows[i].rendered?.says, false)
        XCTAssertEqual(EndgamePace.litCells(b.rows[i]), b.unsaid.cells)
        // Stepping between picks still stops on it.
        let before = b.rows.indices.last { $0 < i && !b.rows[$0].isWord } ?? -1
        XCTAssertEqual(EndgamePace.stepRow(b.rows, from: max(0, before), direction: 1), i)
    }

    func test_anUnsaidPickHasNoCaption_andItsRowStillArrives() throws {
        let b = Self.build()
        let i = try XCTUnwrap(b.rows.firstIndex { $0.rendered?.pick == b.unsaid })
        let tl = EndgameClock.Timeline(rows: b.rows, log: b.log, numbers: .ios, speed: 1)
        XCTAssertFalse(tl.captions.contains { $0.row == i })
        XCTAssertEqual(tl.captions.count, b.rows.filter { $0.rendered?.says == true }.count)
        XCTAssertEqual(tl.arrivals.count, b.rows.count)
        XCTAssertGreaterThanOrEqual(tl.arrivals[i], tl.arrivals[i - 1])
        XCTAssertTrue(tl.total.isFinite)
    }

    func test_anUnsaidPickSaysItsTimeAlone_andIsNotListed() throws {
        let b = Self.build()
        let i = try XCTUnwrap(b.rows.firstIndex { $0.rendered?.pick == b.unsaid })
        XCTAssertEqual(
            EndgameSpokenRow.moment(b.rows[i]), EndgameSentences.clockDigits(b.unsaid.atSeconds))
        XCTAssertNil(EndgamePlayVoice.step(onto: b.rows[i], playing: true))
        let list = EndgameListModel(rows: b.rows, words: b.fixture.words)
        XCTAssertFalse(list.items.contains { $0.id == i })
        XCTAssertTrue(list.items.allSatisfy { $0.pick?.says != false })
        XCTAssertFalse(list.items.contains { $0.spoken.hasSuffix(" ") })
    }

    /// A finish this build cannot say names no word, so it takes in none: the word rows at its
    /// moment keep their rows and the play still ends on it.
    func test_anUnsaidFinishTakesInNoWord() throws {
        let b = Self.build { f in
            f.picks.indices.max { f.picks[$0].atSeconds < f.picks[$1].atSeconds }!
        }
        let shared = EndgameRows.keys(
            EndgameRows.logRows(
                log: b.log, finished: b.fixture.keystrokes.rows, picks: b.fixture.picks,
                words: b.fixture.words, nameOf: { _ in nil }))
        XCTAssertEqual(EndgameRows.keys(b.rows), shared)
        XCTAssertEqual(b.rows.lastIndex(where: \.isPick), b.rows.count - 2)
    }
}

// Between the rows iOS shows (the finish folded) and the shared index, both ways.

final class EndgameRowIndexTests: XCTestCase {
    static func pair(_ key: String) -> (shared: [EndgameRow], shown: [EndgameRow]) {
        let fixture = EndgameFixtures.room(key)
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let log = EndgamePlayLog(fixture.keystrokes)
        return (
            EndgameRows.logRows(
                log: log, finished: fixture.keystrokes.rows, picks: fixture.picks,
                words: fixture.words) { names[$0] },
            EndgameRows.told(
                log: log, finished: fixture.keystrokes.rows, picks: fixture.picks,
                words: fixture.words) { names[$0] }
        )
    }

    /// Each shown row is the shared row with its key; each shared row is shown by the row with its
    /// key, or, taken in by the finish, by the finish's row: a pick row at the word's own moment,
    /// the play's latest. (Where two picks share the latest moment the fold takes the first sent,
    /// as in the one-keystroke case, so the finish's row is not always the last pick row.)
    func check(_ shared: [EndgameRow], _ shown: [EndgameRow], _ name: String) -> Int {
        let index = EndgameRowIndex(shared: shared, shown: shown)
        let sharedKeys = EndgameRows.keys(shared)
        let shownKeys = EndgameRows.keys(shown)
        XCTAssertEqual(index.sharedOf.count, shown.count, name)
        XCTAssertEqual(index.shownOf.count, shared.count, name)
        for (j, i) in index.sharedOf.enumerated() {
            XCTAssertEqual(sharedKeys[i], shownKeys[j], "\(name) shown \(j)")
            XCTAssertEqual(index.shownOf[i], j, "\(name) round trip \(j)")
        }
        XCTAssertEqual(index.sharedOf, index.sharedOf.sorted(), name)
        let latest = shown.compactMap(\.rendered).map(\.pick.atSeconds).max()
        var folded = 0
        for i in shared.indices where !index.sharedOf.contains(i) {
            folded += 1
            XCTAssertTrue(shared[i].isWord, "\(name): \(sharedKeys[i]) is not a word row")
            let finish = shown[index.shownOf[i]]
            XCTAssertTrue(finish.isPick, "\(name): \(sharedKeys[i])")
            XCTAssertEqual(finish.t, shared[i].t, "\(name): \(sharedKeys[i])")
            XCTAssertEqual(finish.rendered?.pick.atSeconds, latest, "\(name): \(sharedKeys[i])")
        }
        XCTAssertEqual(folded, shared.count - shown.count, name)
        return folded
    }

    func test_fixtures_everyShownRowHasItsSharedIndex_andAFoldedWordShowsAsTheFinish() {
        var folded = 0
        for key in EndgameRowsToldTests.rooms {
            let (shared, shown) = Self.pair(key)
            folded += check(shared, shown, key)
        }
        XCTAssertGreaterThan(folded, 0, "no fixture exercised the fold")
    }

    func test_vectors_theMappingHoldsOnEveryCase() throws {
        for c in try EndgameLogRowsVectorTests.cases() {
            let log = EndgamePlayLog(c.keystrokes)
            let picks = EndgameLogRowsVectorTests.asBuilt(c)
            let shared = EndgameRows.logRows(
                log: log, finished: c.keystrokes.rows, picks: picks, words: []) { _ in nil }
            let shown = EndgameRows.told(
                log: log, finished: c.keystrokes.rows, picks: picks, words: []) { _ in nil }
            _ = check(shared, shown, c.name)
        }
    }

    /// The finish at 9 names 3 Across and 2 Down, which keystroke 3 finished at 9: w:3 is taken
    /// in, and shared index 4 shows as the finish's row.
    func test_vectorCase_theFinishTakesInW3() throws {
        let c = try XCTUnwrap(
            EndgameLogRowsVectorTests.cases().first {
                $0.name == "at one instant, a word row comes before a pick row"
            })
        let log = EndgamePlayLog(c.keystrokes)
        let shared = EndgameRows.logRows(
            log: log, finished: c.keystrokes.rows, picks: c.picks, words: []) { _ in nil }
        let shown = EndgameRows.told(
            log: log, finished: c.keystrokes.rows, picks: c.picks, words: []) { _ in nil }
        XCTAssertEqual(
            EndgameRows.keys(shown),
            ["p:opening:0", "w:1", "w:2", "p:run:1600", "p:finish:9000", "e:9000"])
        let index = EndgameRowIndex(shared: shared, shown: shown)
        XCTAssertEqual(index.sharedOf, [0, 1, 2, 3, 5, 6])
        XCTAssertEqual(index.shownOf, [0, 1, 2, 3, 4, 4, 5])
    }

    /// With no fold the two are the same rows, and the mapping is the identity.
    func test_noFold_isTheIdentity() {
        let rows: [EndgameRow] = [.end(t: 0)]
        let index = EndgameRowIndex(shared: rows, shown: rows)
        XCTAssertEqual(index.sharedOf, [0])
        XCTAssertEqual(index.shownOf, [0])
    }
}
