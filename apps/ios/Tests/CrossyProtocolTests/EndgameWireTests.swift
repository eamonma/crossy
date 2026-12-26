import Foundation
import XCTest

@testable import CrossyProtocol

// The endgame's two reads (design/post-game/ENDGAME.md section 7; PROTOCOL.md section 12):
// GET /games/{id}/keystrokes is read whole or not at all, and GET /games/{id}/picks keeps every
// pick it can read and drops the rest. INV-6: the keystrokes type has no field read from a
// solution; every value was typed by a member.

final class EndgameWireTests: XCTestCase {
    private func data(_ object: Any) -> Data {
        try! JSONSerialization.data(withJSONObject: object)
    }

    private let keystrokes: [String: Any] = [
        "durationSeconds": 3.1,
        "events": [
            [
                "cell": 34, "userId": "u1", "value": "S", "atSeconds": 0, "correct": true,
                "first": true,
            ],
            [
                "cell": 35, "userId": "u2", "value": "Q", "atSeconds": 1.4, "correct": false,
                "first": false,
            ],
            [
                "cell": 35, "userId": "u2", "value": NSNull(), "atSeconds": 3.1,
                "correct": false, "first": false,
            ],
        ],
        "rows": [["event": 0, "clues": [["number": 17, "direction": "across"]]]],
    ]

    func test_readsAWellFormedLogAsItIs() throws {
        let log = try XCTUnwrap(EndgameWire.readKeystrokes(data(keystrokes)))
        XCTAssertEqual(log.durationSeconds, 3.1)
        XCTAssertEqual(log.events.count, 3)
        XCTAssertEqual(
            log.events[0],
            EndgameKeystroke(cell: 34, userId: "u1", value: "S", atSeconds: 0, correct: true, first: true))
        XCTAssertNil(log.events[2].value)
        XCTAssertEqual(log.rows, [EndgameFinishedRow(event: 0, clues: [EndgameClue(number: 17, direction: .across)])])
    }

    func test_refusesABodyThatIsNotTheLogsShape_whole() {
        var bad: [[String: Any]] = []
        var noEvents = keystrokes
        noEvents["events"] = nil
        bad.append(noEvents)
        var badCell = keystrokes
        badCell["events"] = [
            ["cell": -1, "userId": "u1", "value": "S", "atSeconds": 0, "correct": true, "first": true]
        ]
        bad.append(badCell)
        var boolAsNumber = keystrokes
        boolAsNumber["events"] = [
            ["cell": 1, "userId": "u1", "value": "S", "atSeconds": 0, "correct": 1, "first": true]
        ]
        bad.append(boolAsNumber)
        var rowPastEnd = keystrokes
        rowPastEnd["rows"] = [["event": 9, "clues": []]]
        bad.append(rowPastEnd)
        var badDirection = keystrokes
        badDirection["rows"] = [["event": 0, "clues": [["number": 1, "direction": "diagonal"]]]]
        bad.append(badDirection)
        var noDuration = keystrokes
        noDuration["durationSeconds"] = "3.1"
        bad.append(noDuration)
        for body in bad { XCTAssertNil(EndgameWire.readKeystrokes(data(body))) }
        XCTAssertNil(EndgameWire.readKeystrokes(Data("not json".utf8)))
        XCTAssertNil(EndgameWire.readKeystrokes(data([1, 2])))
    }

    func test_refusesAClockThatStepsBack() {
        var back = keystrokes
        back["events"] = [
            ["cell": 1, "userId": "u1", "value": "S", "atSeconds": 2, "correct": true, "first": true],
            ["cell": 2, "userId": "u1", "value": "T", "atSeconds": 1, "correct": true, "first": true],
        ]
        back["rows"] = []
        XCTAssertNil(EndgameWire.readKeystrokes(data(back)))
    }

    private func pick(_ over: [String: Any] = [:]) -> [String: Any] {
        var base: [String: Any] = [
            "slot": "stall", "kind": "no-placement", "atSeconds": 812.4,
            "playFromSeconds": 809.9, "cells": [112],
            "sentences": [
                ["key": "noPlacement.gap", "args": ["span": ["duration": 94.4], "count": ["count": 23]]]
            ],
        ]
        for (k, v) in over { base[k] = v }
        return base
    }

    func test_readsWellFormedPicksInTheOrderSent() throws {
        let picks = try XCTUnwrap(
            EndgameWire.readPicks(data(["pickerVersion": 0, "picks": [pick(), pick(["atSeconds": 900])]])))
        XCTAssertEqual(picks.map(\.atSeconds), [812.4, 900])
        XCTAssertEqual(picks[0].cells, [112])
        XCTAssertEqual(picks[0].sentences[0].key, "noPlacement.gap")
        XCTAssertEqual(
            picks[0].sentences[0].args["span"], .object(["duration": .number(94.4)]))
    }

    func test_refusesABodyWithNoListOfPicks() {
        XCTAssertNil(EndgameWire.readPicks(data(["pickerVersion": 0])))
        XCTAssertNil(EndgameWire.readPicks(data(["picks": "none"])))
    }

    func test_dropsAPickItCannotReadAndKeepsTheRest() throws {
        let picks = try XCTUnwrap(
            EndgameWire.readPicks(
                data([
                    "picks": [
                        pick(["cells": [-3]]), pick(["atSeconds": "soon"]), pick(["sentences": [["key": 4]]]),
                        pick(),
                    ]
                ])))
        XCTAssertEqual(picks.count, 1)
    }

    func test_keepsAPickOfAKindAndSlotItHasNeverHeardOf() throws {
        let picks = try XCTUnwrap(
            EndgameWire.readPicks(data(["picks": [pick(["kind": "eclipse", "slot": "weather"])]])))
        XCTAssertEqual(picks.first?.kind, "eclipse")
    }

    // Picker version 3 (ENDGAME.md section 5.8): `tier` and `short` are additive (PROTOCOL.md
    // section 14). A build reads a beat's tier and every pick's short form; a pick without them,
    // or with a tier it does not know, is a full moment; any other unknown field is ignored.
    func test_readsABeatsTierAndAShortForm_andAPickWithoutThemIsFull() throws {
        let short: [String: Any] = ["key": "toGo.squares", "args": ["count": ["count": 10]]]
        let picks = try XCTUnwrap(
            EndgameWire.readPicks(
                data([
                    "pickerVersion": 3,
                    "picks": [
                        pick(["tier": "beat", "short": short, "flourish": ["any": "thing"]]),
                        pick(["tier": "aside", "short": "a line"]),
                        pick(),
                    ],
                ])))
        XCTAssertEqual(picks.count, 3)
        XCTAssertEqual(picks[0].tier, .beat)
        XCTAssertTrue(picks[0].isBeat)
        XCTAssertEqual(picks[0].short?.key, "toGo.squares")
        XCTAssertEqual(picks[0].short?.args["count"], .object(["count": .number(10)]))
        XCTAssertEqual(picks[1].tier, .full, "a tier this build does not know is full")
        XCTAssertNil(picks[1].short, "a short form that is not a sentence is none")
        XCTAssertEqual(picks[2].tier, .full)
        XCTAssertNil(picks[2].short)
        XCTAssertEqual(picks[0].sentences, picks[2].sentences)
    }

    func test_aBooleanIsNeverReadAsANumber() throws {
        let picks = try XCTUnwrap(
            EndgameWire.readPicks(
                data([
                    "picks": [
                        pick(["sentences": [["key": "run.finished", "args": ["count": ["count": true]]]]])
                    ]
                ])))
        XCTAssertEqual(picks[0].sentences[0].args["count"], .object(["count": .bool(true)]))
    }

    // MARK: - Titles (ENDGAME.md section 5.9, the `titles` of section 7.2)

    private func title(_ over: [String: Any] = [:]) -> [String: Any] {
        var base: [String: Any] = [
            "kind": "sprinter", "userIds": ["u1"], "atSeconds": 724.1, "cells": [40, 41, 42],
            "name": ["key": "sprinter.name", "args": [:]],
            "line": [
                "key": "sprinter.line",
                "args": ["count": ["count": 11], "amount": ["numeral": 11], "span": ["duration": 29.4]],
            ],
        ]
        for (k, v) in over { base[k] = v }
        return base
    }

    func test_readsTheTitlesBesideThePicks_inTheOrderSent() throws {
        let room = title([
            "kind": "rush-hour", "userIds": [], "cells": [],
            "name": ["key": "rushHour.name", "args": [:]],
        ])
        let body = try XCTUnwrap(
            EndgameWire.readPicksBody(
                data(["pickerVersion": 3, "picks": [pick()], "titles": ["reveal": [title(), room]]])))
        XCTAssertEqual(body.picks.count, 1)
        XCTAssertEqual(body.titles.map(\.kind), ["sprinter", "rush-hour"])
        XCTAssertEqual(body.titles[0].userIds, ["u1"])
        XCTAssertEqual(body.titles[0].atSeconds, 724.1)
        XCTAssertEqual(body.titles[0].cells, [40, 41, 42])
        XCTAssertEqual(body.titles[0].name, EndgameSentence(key: "sprinter.name", args: [:]))
        XCTAssertEqual(body.titles[0].line.key, "sprinter.line")
        XCTAssertEqual(body.titles[0].line.args["amount"], .object(["numeral": .number(11)]))
        XCTAssertEqual(body.titles[1].userIds, [], "a moment that is the whole room's names nobody")
    }

    func test_aBodyWithoutTitlesReadsNone_andItsPicksAsEver() throws {
        let plain = try XCTUnwrap(EndgameWire.readPicksBody(data(["pickerVersion": 3, "picks": [pick()]])))
        XCTAssertEqual(plain.titles, [])
        XCTAssertEqual(plain.picks, EndgameWire.readPicks(data(["pickerVersion": 3, "picks": [pick()]])))
        for odd: Any in ["soon", NSNull(), ["reveal": "soon"], ["credits": [title()]]] {
            let body = try XCTUnwrap(
                EndgameWire.readPicksBody(data(["pickerVersion": 3, "picks": [pick()], "titles": odd])))
            XCTAssertEqual(body.titles, [], "\(odd)")
            XCTAssertEqual(body.picks, plain.picks)
        }
        XCTAssertNil(EndgameWire.readPicksBody(data(["titles": ["reveal": [title()]]])), "no picks, no body")
    }

    func test_aTitleNotOfTheContractsShapeIsDropped_andTheRestStand() throws {
        var noName = title()
        noName["name"] = nil
        let bad: [[String: Any]] = [
            title(["kind": 3]),
            title(["userIds": ["u1", 2]]),
            title(["userIds": "u1"]),
            title(["atSeconds": -1]),
            title(["atSeconds": "late"]),
            title(["cells": [1.5]]),
            title(["cells": [true]]),
            title(["line": ["key": "sprinter.line"]]),
            noName,
        ]
        let body = try XCTUnwrap(
            EndgameWire.readPicksBody(
                data(["picks": [], "titles": ["reveal": [title(["kind": "first"])] + bad + [title(["kind": "last"])]]])))
        XCTAssertEqual(body.titles.map(\.kind), ["first", "last"])
    }

    // MARK: - Personalities (design/post-game/PERSONALITIES.md, the `personalities` of PROTOCOL.md 12)

    private func person(_ over: [String: Any] = [:]) -> [String: Any] {
        var base: [String: Any] = [
            "userId": "u1", "kind": "meddler", "name": ["key": "meddler.name", "args": [:]],
            "line": ["key": "meddler.line", "args": ["count": ["count": 22], "amount": ["numeral": 22]]],
        ]
        for (k, v) in over { base[k] = v }
        return base
    }

    func test_readsWhatEveryoneWasLike_inTheOrderSent() throws {
        let body = try XCTUnwrap(
            EndgameWire.readPicksBody(
                data(["picks": [pick()], "personalities": [person(), person(["userId": "u2", "kind": "new"])]])))
        XCTAssertEqual(body.personalities.map(\.userId), ["u1", "u2"])
        XCTAssertEqual(body.personalities[0].name, EndgameSentence(key: "meddler.name", args: [:]))
        XCTAssertEqual(body.personalities[0].line.args["amount"], .object(["numeral": .number(22)]))
        XCTAssertEqual(body.picks.count, 1)
    }

    func test_aBodyWithoutPersonalitiesHasNone() throws {
        for odd: Any? in [nil, "soon", NSNull(), ["u1": person()]] {
            var raw: [String: Any] = ["picks": [pick()]]
            raw["personalities"] = odd
            let body = try XCTUnwrap(EndgameWire.readPicksBody(data(raw)))
            XCTAssertEqual(body.personalities, [], "\(String(describing: odd))")
            XCTAssertEqual(body.picks.count, 1)
        }
    }

    func test_somebodyNotOfTheContractsShapeIsLeftOut_andTheRestStand() throws {
        var noLine = person()
        noLine["line"] = nil
        let bad: [Any] = [
            person(["userId": 3]), person(["name": "a meddler"]), person(["line": ["key": "meddler.line"]]),
            noLine, "u1",
        ]
        let list: [Any] = [person(["userId": "first"])] + bad + [person(["userId": "last", "kind": 7])]
        let body = try XCTUnwrap(EndgameWire.readPicksBody(data(["picks": [], "personalities": list])))
        XCTAssertEqual(body.personalities.map(\.userId), ["first", "last"], "the kind is information")
    }
}
