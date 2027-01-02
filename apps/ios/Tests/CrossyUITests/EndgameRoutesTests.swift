import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The endgame's two reads and the states they add up to (design/post-game/ENDGAME.md section 3).
// A 404 is asked again, since a client can see completion a beat before the server flushes it, and so
// is a failure that may pass; a 403 never is, since a later joiner is an ordinary answer (INV-6);
// everything else that is not a usable body is one quiet answer.

final class EndgameRoutesTests: XCTestCase {
    private actor Script {
        var answers: [EndgameAnswer]
        var asked = 0
        var slept: [Double] = []
        init(_ answers: [EndgameAnswer]) { self.answers = answers }
        func next() -> EndgameAnswer {
            asked += 1
            return answers.isEmpty ? .failed : answers.removeFirst()
        }
        func sleep(_ seconds: Double) { slept.append(seconds) }
    }

    private func read(_ answers: [EndgameAnswer]) async -> (EndgameRoute<Int>, Script) {
        let script = Script(answers)
        let result = await EndgameRoute.read(
            fetch: { await script.next() },
            parse: { Int(String(decoding: $0, as: UTF8.self)) },
            sleep: { await script.sleep($0) })
        return (result, script)
    }

    func test_answersOkWithTheParsedBody() async {
        let (result, script) = await read([.ok(Data("7".utf8))])
        XCTAssertEqual(result, .ok(7))
        let asked = await script.asked
        XCTAssertEqual(asked, 1)
    }

    func test_INV6_a403IsALaterJoiner_neverRetriedAndNeverAnError() async {
        let (result, script) = await read([.forbidden, .ok(Data("7".utf8))])
        XCTAssertEqual(result, .forbidden)
        let asked = await script.asked
        XCTAssertEqual(asked, 1)
    }

    func test_asksAgain_waitingLongerEachTime_thenGivesUpQuietly() async {
        let (late, lateScript) = await read([.notYet, .notYet, .ok(Data("3".utf8))])
        XCTAssertEqual(late, .ok(3))
        let lateSlept = await lateScript.slept
        XCTAssertEqual(lateSlept, [0.7, 1.4])

        let (never, neverScript) = await read([.notYet, .notYet, .notYet, .notYet, .ok(Data("3".utf8))])
        XCTAssertEqual(never, .absent)
        let asked = await neverScript.asked
        XCTAssertEqual(asked, 4)
        let neverSlept = await neverScript.slept
        XCTAssertEqual(neverSlept, [0.7, 1.4, 2.8])
    }

    func test_aFailureThatWillNotPassAndAMalformedBodyAreAbsent_andAskedForOnce() async {
        for answer in [EndgameAnswer.failed, .ok(Data("seven".utf8))] {
            let (result, script) = await read([answer, .ok(Data("7".utf8))])
            XCTAssertEqual(result, .absent)
            let asked = await script.asked
            XCTAssertEqual(asked, 1)
        }
    }

    func test_aRefusalIsReadByItsStatus() {
        XCTAssertEqual(EndgameAnswer.refusal(status: 403), .forbidden)
        XCTAssertEqual(EndgameAnswer.refusal(status: 404), .notYet, "a finish the server has not written yet")
        XCTAssertEqual(EndgameAnswer.refusal(status: 500), .notYet)
        XCTAssertEqual(EndgameAnswer.refusal(status: 503), .notYet)
        XCTAssertEqual(EndgameAnswer.refusal(status: 400), .failed)
    }

    // MARK: - The states of ENDGAME.md section 3

    private let log = EndgameKeystrokes(durationSeconds: 1, events: [], rows: [])
    private let picks = [
        EndgamePick(
            slot: "opening", kind: "first-square", atSeconds: 0, playFromSeconds: 0, cells: [0],
            sentences: [])
    ]

    func test_waitsForBothAnswersBeforeItSettlesOnAForm() {
        XCTAssertEqual(EndgameData.from(keystrokes: nil, picks: .ok(picks)), .loading)
        XCTAssertEqual(EndgameData.from(keystrokes: .ok(log), picks: nil), .loading)
    }

    func test_bothRoutesAnswer_thePlay() {
        XCTAssertEqual(
            EndgameData.from(keystrokes: .ok(log), picks: .ok(picks)), .play(log, picks))
    }

    func test_INV6_aLaterJoinerHasPicksAndA403_andGetsTheListWithNoPlay() {
        XCTAssertEqual(EndgameData.from(keystrokes: .forbidden, picks: .ok(picks)), .list(picks))
    }

    func test_theKeystrokesFailForAnyOtherReason_stillTheList() {
        XCTAssertEqual(EndgameData.from(keystrokes: .absent, picks: .ok(picks)), .list(picks))
    }

    func test_neitherRouteAnswers_theFinishedBoardAtRest() {
        XCTAssertEqual(EndgameData.from(keystrokes: .absent, picks: .absent), .rest)
        XCTAssertEqual(EndgameData.from(keystrokes: .forbidden, picks: .forbidden), .rest)
    }

    func test_theKeystrokesAnswerAndThePicksDoNot_thePlayWithNoPick() {
        XCTAssertEqual(EndgameData.from(keystrokes: .ok(log), picks: .absent), .play(log, []))
    }

    // MARK: - Titles ride the picks route (ENDGAME.md section 7.2)

    private static let titledPicks = Data(
        """
        {"pickerVersion": 3, "picks": [],
         "titles": {"reveal": [{"kind": "closer", "userIds": ["u1"], "atSeconds": 99, "cells": [24],
           "name": {"key": "closer.name", "args": {}},
           "line": {"key": "closer.line", "args": {"clue": {"clue": {"number": 14, "direction": "across"}},
                                                   "span": {"duration": 120}}}}]}}
        """.utf8)

    private static let keystrokesBody = Data(
        #"{"durationSeconds": 1, "events": [{"cell": 0, "userId": "u1", "value": "A", "atSeconds": 1, "correct": true, "first": true}], "rows": []}"#
            .utf8)

    func test_theTitlesArriveWithThePicks_forThePlayAndForTheList() async {
        let play = await EndgameSource(
            keystrokes: { .ok(Self.keystrokesBody) }, picks: { .ok(Self.titledPicks) }
        ).loadTitled()
        XCTAssertEqual(play.titles.map(\.kind), ["closer"])
        if case .play = play.data {} else { XCTFail("the play") }
        let list = await EndgameSource(
            keystrokes: { .forbidden }, picks: { .ok(Self.titledPicks) }
        ).loadTitled()
        XCTAssertEqual(list.titles.map(\.kind), ["closer"])
        XCTAssertEqual(list.data, .list([]))
    }

    func test_noPicks_noTitles_andTheFormIsAsItWas() async {
        let none = await EndgameSource(
            keystrokes: { .ok(Self.keystrokesBody) }, picks: { .failed }
        ).loadTitled()
        XCTAssertEqual(none.titles, [])
        let plain = await EndgameSource(
            keystrokes: { .ok(Self.keystrokesBody) }, picks: { .failed }
        ).load()
        XCTAssertEqual(none.data, plain)
    }

    // MARK: - Personalities ride the picks route (design/post-game/PERSONALITIES.md)

    private static let personalPicks = Data(
        """
        {"picks": [], "personalities": [{"userId": "u1", "kind": "wanderer",
           "name": {"key": "wanderer.name", "args": {}}, "line": {"key": "wanderer.lineAll", "args": {}}}]}
        """.utf8)

    func test_whatEveryoneWasLikeArrivesWithThePicks_forThePlayAndForALaterJoiner() async {
        for keystrokes in [EndgameAnswer.ok(Self.keystrokesBody), .forbidden] {
            let load = await EndgameSource(
                keystrokes: { keystrokes }, picks: { .ok(Self.personalPicks) }
            ).loadTitled()
            XCTAssertEqual(load.personalities.map(\.userId), ["u1"])
        }
        let none = await EndgameSource(
            keystrokes: { .ok(Self.keystrokesBody) }, picks: { .failed }
        ).loadTitled()
        XCTAssertEqual(none.personalities, [])
    }
}
