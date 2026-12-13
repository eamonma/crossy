import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The rows as iOS tells them (ENDGAME-SURFACE.md section 2.1): the opening in two rows, and the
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

    static func seconds(_ json: EndgameJSON?) -> Double? {
        guard case .object(let o)? = json, case .number(let s)? = o["time"] else { return nil }
        return s
    }

    // MARK: - The opening in two rows

    func test_opening_splitsAtTheSentenceCarryingATimeAndAClue_theSecondAtThatTime() {
        var split = 0
        for key in Self.rooms {
            let fixture = EndgameFixtures.room(key)
            guard let opening = fixture.picks.first(where: { $0.slot == "opening" }),
                opening.sentences.count == 2
            else { continue }
            let picks = EndgameRows.splitOpening(fixture.picks, words: fixture.words)
            XCTAssertEqual(picks.count, fixture.picks.count + 1, key)
            let parts = picks.filter { $0.slot == "opening" }
            guard parts.count == 2 else { XCTFail(key); continue }
            split += 1
            XCTAssertEqual(parts[0].sentences, Array(opening.sentences.prefix(1)), key)
            XCTAssertEqual(parts[0].atSeconds, opening.atSeconds, key)
            XCTAssertEqual(parts[0].cells, opening.cells, key)
            // The moment is the typed value the wire sent.
            let at = Self.seconds(opening.sentences[1].args["time"])
            XCTAssertEqual(parts[1].atSeconds, at, key)
            XCTAssertEqual(parts[1].playFromSeconds, at, key)
            XCTAssertEqual(parts[1].sentences, Array(opening.sentences.dropFirst()), key)
            // It lights the clue it names.
            guard case .object(let c)? = opening.sentences[1].args["clue"] else {
                return XCTFail(key)
            }
            let clue = EndgameWire.clue(c["clue"])
            XCTAssertEqual(parts[1].cells, fixture.words.first { $0.clue == clue }?.cells, key)
        }
        XCTAssertGreaterThan(split, 0, "no fixture exercised the split")
    }

    func test_opening_leavesEveryOtherPickAlone() {
        for key in Self.rooms {
            let fixture = EndgameFixtures.room(key)
            let picks = EndgameRows.splitOpening(fixture.picks, words: fixture.words)
            XCTAssertEqual(
                picks.filter { $0.slot != "opening" }, fixture.picks.filter { $0.slot != "opening" },
                key)
        }
    }

    func test_opening_aLaterSentenceWithoutBothValuesDoesNotSplit() {
        let sentence = EndgameSentence(key: "opening.square", args: [:])
        let timeOnly = EndgameSentence(key: "x", args: ["time": .object(["time": .number(40)])])
        let one = EndgameJSON.object(["number": .number(1), "direction": .string("across")])
        let clueOnly = EndgameSentence(key: "y", args: ["clue": .object(["clue": one])])
        let words = [
            EndgameWord(clue: EndgameClue(number: 1, direction: .across), cells: [0, 1], text: nil)
        ]
        for later in [timeOnly, clueOnly] {
            let pick = EndgamePick(
                slot: "opening", kind: "opening", atSeconds: 10, playFromSeconds: 2, cells: [0],
                sentences: [sentence, later])
            XCTAssertEqual(EndgameRows.splitOpening([pick], words: words), [pick])
        }
    }

    func test_opening_aTimeBeforeThePicksMomentDoesNotSplit() {
        let fixture = EndgameFixtures.room("seven")
        guard let opening = fixture.picks.first(where: { $0.slot == "opening" }),
            opening.sentences.count == 2
        else { return }
        var args = opening.sentences[1].args
        args["time"] = .object(["time": .number(opening.atSeconds - 1)])
        let early = EndgamePick(
            slot: opening.slot, kind: opening.kind, atSeconds: opening.atSeconds,
            playFromSeconds: opening.playFromSeconds, cells: opening.cells,
            sentences: [opening.sentences[0], EndgameSentence(key: opening.sentences[1].key, args: args)])
        XCTAssertEqual(EndgameRows.splitOpening([early], words: fixture.words), [early])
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
