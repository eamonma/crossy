import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The rows as iOS tells them (ENDGAME-SURFACE.md section 2.1): the opening as one row, and the
// finish taking in the words it reports. Both read typed values the wire sent, never a pick's kind,
// and the device invents no moment.

final class EndgameRowsToldTests: XCTestCase {
    static let rooms = ["four", "seven", "big", "solo", "sittings"]

    struct Built {
        let fixture: EndgameFixture
        let log: EndgamePlayLog
        let rows: [EndgameRow]
    }

    static func build(_ key: String) -> Built {
        let fixture = EndgameFixtures.room(key)
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let log = EndgamePlayLog(fixture.keystrokes)
        let rows = EndgameRows.told(
            log: log, finished: fixture.keystrokes.rows, picks: fixture.picks,
            words: fixture.words, nameOf: { names[$0] })
        return Built(fixture: fixture, log: log, rows: rows)
    }

    // MARK: - The opening is one row (owner ruling 2026-12-13: "the first keystroke is good")

    /// The opening pick renders as one row at its own moment, lighting the squares it was sent.
    /// The device makes no first-word row and no moment of its own.
    func test_opening_isOneRow_asSent() {
        for key in Self.rooms {
            let b = Self.build(key)
            guard let sent = b.fixture.picks.first(where: { $0.slot == "opening" }) else {
                XCTFail("\(key): no opening")
                continue
            }
            let openings = b.rows.compactMap(\.rendered).filter { $0.pick.slot == "opening" }
            XCTAssertEqual(openings.count, 1, key)
            XCTAssertEqual(openings.first?.pick, sent, key)
            XCTAssertEqual(b.rows.first(where: \.isPick)?.rendered?.pick, sent, key)
            // Every pick the wire sent is one row, no more.
            XCTAssertEqual(b.rows.filter(\.isPick).count, b.fixture.picks.count, key)
        }
    }

    /// An opening that still carries a first-word sentence (a server from before the ruling)
    /// stays one row at its own moment: nothing is split off to the word's time.
    func test_opening_aFirstWordSentenceIsNotSplitOff() {
        let fixture = EndgameFixtures.room("seven")
        let log = EndgamePlayLog(fixture.keystrokes)
        guard let opening = fixture.picks.first(where: { $0.slot == "opening" }),
            let row = fixture.keystrokes.rows.first, let clue = row.clues.first
        else { return XCTFail("no opening") }
        let word = EndgameSentence(
            key: "opening.word",
            args: [
                "clue": .object([
                    "clue": .object([
                        "number": .number(Double(clue.number)),
                        "direction": .string(clue.direction.rawValue),
                    ])
                ]),
                "time": .object(["time": .number(log.events[row.event].atSeconds)]),
            ])
        let legacy = EndgamePick(
            slot: opening.slot, kind: opening.kind, atSeconds: opening.atSeconds,
            playFromSeconds: opening.playFromSeconds, cells: opening.cells,
            sentences: opening.sentences + [word])
        let picks = fixture.picks.map { $0.slot == "opening" ? legacy : $0 }
        let rows = EndgameRows.told(
            log: log, finished: fixture.keystrokes.rows, picks: picks, words: fixture.words
        ) { _ in "Ines" }
        let openings = rows.compactMap(\.rendered).filter { $0.pick.slot == "opening" }
        XCTAssertEqual(openings.count, 1)
        XCTAssertEqual(openings.first?.pick, legacy)
    }

    /// The fixtures play the server's part as the ruling has it: the opening is the first
    /// keystroke that writes a letter, right or wrong, in one sentence naming its typist and the
    /// word it was typed in (across first), lighting its square, its lead-in clamped at zero.
    func test_fixtures_theOpeningIsTheFirstKeystroke_rightOrWrong_oneSentence() {
        for fixture in EndgameFixtures.all {
            let key = fixture.key
            guard let first = fixture.keystrokes.events.first(where: { $0.value != nil }),
                let o = fixture.picks.first(where: { $0.slot == "opening" })
            else {
                XCTFail("\(key): no opening")
                continue
            }
            XCTAssertEqual(o.atSeconds, first.atSeconds, key)
            XCTAssertEqual(o.playFromSeconds, max(0, first.atSeconds - 2.5), key)
            XCTAssertEqual(o.cells, [first.cell], key)
            XCTAssertEqual(o.sentences.map(\.key), ["opening.square"], key)
            guard case .object(let user)? = o.sentences.first?.args["user"],
                case .string(let id)? = user["user"],
                case .object(let c)? = o.sentences.first?.args["clue"]
            else {
                XCTFail("\(key): the sentence's values")
                continue
            }
            XCTAssertEqual(id, first.userId, key)
            let across = fixture.words.first {
                $0.clue.direction == .across && $0.cells.contains(first.cell)
            }
            let any = fixture.words.first { $0.cells.contains(first.cell) }
            XCTAssertEqual(EndgameWire.clue(c["clue"]), (across ?? any)?.clue, key)
        }
    }

    // MARK: - The finish takes in the words it reports

    func test_finish_namedWordsFinishedAtItsMomentLoseTheirRows_andTheFinishLightsThem() {
        var folded = 0
        for key in Self.rooms {
            let b = Self.build(key)
            guard let i = b.rows.lastIndex(where: \.isPick), let p = b.rows[i].rendered else {
                return XCTFail(key)
            }
            XCTAssertEqual(b.rows[i].t, p.pick.atSeconds, key)
            let lit = Set(EndgamePace.litCells(b.rows[i]))
            for clue in p.clues {
                for row in b.rows {
                    if case .word(let t, _, let words) = row, t == p.pick.atSeconds {
                        XCTAssertFalse(words.contains { $0.clue == clue }, "\(key): \(clue) kept a row")
                    }
                }
            }
            let then = b.fixture.keystrokes.rows.filter {
                b.log.events[$0.event].atSeconds == p.pick.atSeconds
            }.flatMap(\.clues)
            for clue in then where p.clues.contains(clue) {
                folded += 1
                let cells = b.fixture.words.first { $0.clue == clue }?.cells ?? []
                XCTAssertTrue(Set(cells).isSubset(of: lit), "\(key): \(clue) is not lit")
            }
            XCTAssertTrue(Set(p.pick.cells.prefix(1)).isSubset(of: lit), key)
        }
        XCTAssertGreaterThan(folded, 0, "no fixture exercised the fold")
    }

    func test_finish_aWordFinishedThenThatTheSentenceDoesNotNameKeepsItsRow() {
        let fixture = EndgameFixtures.room("seven")
        let log = EndgamePlayLog(fixture.keystrokes)
        let names = Dictionary(uniqueKeysWithValues: fixture.members.map { ($0.userId, $0.name) })
        let picks = EndgameSentences.renderAll(fixture.picks) { names[$0] }
        guard let last = picks.max(by: { $0.pick.atSeconds < $1.pick.atSeconds }),
            let event = log.events.lastIndex(where: { $0.atSeconds == last.pick.atSeconds })
        else { return XCTFail("no finish") }
        // A word the sentence does not name, finished on the finish's keystroke.
        let stranger = fixture.words.first { !last.clues.contains($0.clue) }!
        let finished = fixture.keystrokes.rows + [EndgameFinishedRow(event: event, clues: [stranger.clue])]
        let rows = EndgameRows.foldFinish(
            log: log, finished: finished, picks: picks, words: EndgameRows.index(fixture.words))
        let kept = rows.contains { row in
            if case .word(_, _, let words) = row { return words.contains { $0.clue == stranger.clue } }
            return false
        }
        XCTAssertTrue(kept)
    }

    func test_finish_isFollowedOnlyByTheEndRow_andMarginTimesRunInOrder() {
        for key in Self.rooms {
            let b = Self.build(key)
            XCTAssertEqual(b.rows.lastIndex(where: \.isPick), b.rows.count - 2, key)
            for i in b.rows.indices.dropFirst() {
                XCTAssertGreaterThanOrEqual(b.rows[i].t, b.rows[i - 1].t, "\(key) row \(i)")
            }
        }
    }

    func test_finish_withNoPicks_isTheRowsAsSent() {
        let fixture = EndgameFixtures.room("four")
        let log = EndgamePlayLog(fixture.keystrokes)
        let index = EndgameRows.index(fixture.words)
        XCTAssertEqual(
            EndgameRows.foldFinish(log: log, finished: fixture.keystrokes.rows, picks: [], words: index),
            EndgameRows.rows(log: log, finished: fixture.keystrokes.rows, picks: [], words: index))
    }
}
