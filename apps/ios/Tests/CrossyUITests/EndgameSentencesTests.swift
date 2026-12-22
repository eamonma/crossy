import CrossyCopy
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// A pick's words on iOS (design/post-game/ENDGAME.md section 6). The server chooses the
// sentences; this device looks each key up, formats the typed values and joins the result. These
// hold the lookup table to the contract (vectors/endgame/sentence-keys.json), every form the
// server can emit to a rendered paragraph (vectors/endgame/sentences.json), each value type to its
// format, and the drop rule: an unknown key, an unknown value type, a malformed value or a missing
// argument drops the pick whole. Nothing here reads a pick's kind or slot.

final class EndgameSentencesTests: XCTestCase {
    private static let vectors: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/endgame")

    private static func json(_ name: String) throws -> Any {
        try JSONSerialization.jsonObject(
            with: Data(contentsOf: vectors.appendingPathComponent(name)))
    }

    private let names = ["u1": "Ada", "u2": "Bo", "u3": "Cy Twombly"]
    private func nameOf(_ id: String) -> String? { names[id] }

    private func pick(
        _ sentences: [EndgameSentence], kind: String = "first-square", slot: String = "opening"
    ) -> EndgamePick {
        EndgamePick(
            slot: slot, kind: kind, atSeconds: 4, playFromSeconds: 1.5, cells: [0],
            sentences: sentences)
    }

    private func s(_ key: String, _ args: [String: EndgameJSON]) -> EndgameSentence {
        EndgameSentence(key: key, args: args)
    }

    private func user(_ id: String) -> EndgameJSON { .object(["user": .string(id)]) }
    private func clue(_ n: Int, _ d: String) -> EndgameJSON {
        .object(["clue": .object(["number": .number(Double(n)), "direction": .string(d)])])
    }
    private func duration(_ x: Double) -> EndgameJSON { .object(["duration": .number(x)]) }
    private func time(_ x: Double) -> EndgameJSON { .object(["time": .number(x)]) }
    private func count(_ x: Double) -> EndgameJSON { .object(["count": .number(x)]) }
    private func number(_ x: Double) -> EndgameJSON { .object(["number": .number(x)]) }

    private func render(_ sentences: [EndgameSentence]) -> RenderedPick? {
        EndgameSentences.render(pick(sentences), nameOf: nameOf)
    }

    // MARK: - The table is the contract's keys

    func test_knowsEveryKeyOfTheVector_withItsArgumentNamesAndTypes() throws {
        let vector = try XCTUnwrap(Self.json("sentence-keys.json") as? [String: Any])
        XCTAssertEqual(vector["prefix"] as? String, "endgame.pick")
        let keys = try XCTUnwrap(vector["keys"] as? [[String: Any]])
        var want: [String: [String: String]] = [:]
        for entry in keys {
            want[try XCTUnwrap(entry["key"] as? String)] = try XCTUnwrap(
                entry["args"] as? [String: String])
        }
        let have = EndgameSentences.keys.mapValues { $0.mapValues(\.rawValue) }
        XCTAssertEqual(have, want)
        XCTAssertEqual(have.count, 71)
    }

    func test_everySentenceTheServerCanEmitRenders() throws {
        let cases = try XCTUnwrap(Self.json("sentences.json") as? [[String: Any]])
        XCTAssertGreaterThan(cases.count, 10)
        for entry in cases {
            let name = entry["name"] as? String ?? "?"
            let then = try XCTUnwrap(entry["then"] as? [[String: Any]], name)
            let body = try JSONSerialization.data(withJSONObject: [
                "picks": [
                    [
                        "slot": "x", "kind": "x", "atSeconds": 1, "playFromSeconds": 0,
                        "cells": [], "sentences": then,
                    ]
                ]
            ])
            let wire = try XCTUnwrap(EndgameWire.readPicks(body)?.first, name)
            let rendered = try XCTUnwrap(EndgameSentences.render(wire, nameOf: nameOf), name)
            XCTAssertFalse(rendered.text.contains("{"), name)
            XCTAssertFalse(rendered.text.contains("%"), name)
            XCTAssertFalse(rendered.text.contains("\u{0}"), name)
            XCTAssertEqual(rendered.text.components(separatedBy: ". ").count, then.count, name)
        }
    }

    // MARK: - Values are formatted by their type

    func test_aPersonIsTheDisplayName_asAPartOfItsOwnSoTheDotCanSitBesideIt() {
        let r = render([s("opening.square", ["user": user("u3"), "clue": clue(17, "across")])])
        XCTAssertEqual(
            r?.parts,
            [.person(userId: "u3", name: "Cy Twombly"), .text(" placed the first square in 17 Across.")])
        XCTAssertEqual(r?.text, "Cy Twombly placed the first square in 17 Across.")
    }

    func test_namesAPersonItCannotResolveWithUnknownSolver() {
        let r = render([s("wrongLetter.replaced", ["user": user("gone")])])
        XCTAssertEqual(r?.parts.first, .person(userId: "gone", name: Copy.analysis.unknownSolver))
    }

    func test_aDisplayNameHoldingFormatSyntaxIsPlacedWholeAndSplitsNothing() {
        let odd = "%1$@ {clue} \u{0}0\u{0}"
        let r = EndgameSentences.render(
            pick([s("wrongLetter.erased", ["user": user("odd")])]),
            nameOf: { $0 == "odd" ? odd : nil })
        XCTAssertEqual(r?.parts, [.person(userId: "odd", name: odd), .text(" erased the wrong letter.")])
    }

    func test_aClueIsTheClueName() {
        let r = render([s("opening.word", ["clue": clue(2, "down"), "time": time(31.2)])])
        XCTAssertEqual(r?.text, "The first word, 2 Down, was finished at 0:31.")
        XCTAssertEqual(r?.clues, [EndgameClue(number: 2, direction: .down)])
    }

    func test_aTimeIsClockDigits_flooredToASecond() {
        XCTAssertEqual(EndgameSentences.clockDigits(0), "0:00")
        XCTAssertEqual(EndgameSentences.clockDigits(59.99), "0:59")
        XCTAssertEqual(EndgameSentences.clockDigits(812.4), "13:32")
        XCTAssertEqual(EndgameSentences.clockDigits(3600), "1:00:00")
        XCTAssertEqual(EndgameSentences.clockDigits(3725.9), "1:02:05")
    }

    func test_aDurationIsClockDigits_floored_andNeverUnderOneSecond() {
        XCTAssertEqual(EndgameSentences.spanDigits(0), "0:01")
        XCTAssertEqual(EndgameSentences.spanDigits(0.4), "0:01")
        XCTAssertEqual(EndgameSentences.spanDigits(94.4), "1:34")
        XCTAssertEqual(EndgameSentences.spanDigits(5400), "1:30:00")
    }

    func test_aCountSelectsThePluralAndPrintsAsDigits() {
        XCTAssertEqual(render([s("run.finished", ["count": count(1)])])?.text, "That finished 1 word.")
        XCTAssertEqual(render([s("run.finished", ["count": count(4)])])?.text, "That finished 4 words.")
    }

    func test_aCountMaySelectWithoutPrinting_soTheSecondSentenceAgrees() {
        XCTAssertEqual(
            render([s("writtenOver.rightAgain", ["count": count(1), "span": duration(8.2)])])?.text,
            "The square was right again within 0:08.")
        XCTAssertEqual(
            render([s("writtenOver.rightAgain", ["count": count(3), "span": duration(8.2)])])?.text,
            "The squares were right again within 0:08.")
    }

    func test_aNumberPrintsAsDigitsAndSelectsNothing() {
        XCTAssertEqual(
            render([s("check.tally", ["approvals": number(1), "electorate": number(3)])])?.text,
            "1 of 3 approved.")
    }

    func test_joinsSentencesInOrderWithTheCatalogsJoin_namesKeptAsParts() {
        let r = render([
            s("silence.gap", ["span": duration(245)]),
            s("silence.next", ["user": user("u2"), "clue": clue(17, "across")]),
        ])
        XCTAssertEqual(
            r?.text,
            Copy.endgame.sentenceJoin(
                before: "Nobody typed for 4:05.", after: "Bo typed next in 17 Across."))
        XCTAssertEqual(
            r?.parts,
            [
                .text("Nobody typed for 4:05. "), .person(userId: "u2", name: "Bo"),
                .text(" typed next in 17 Across."),
            ])
    }

    func test_twoPeopleInOneSentenceAreTwoParts_inTheMessagesOrder() {
        let r = render([
            s(
                "traded",
                [
                    "first": user("u1"), "second": user("u2"), "count": count(4),
                    "clue": clue(9, "down"),
                ])
        ])
        XCTAssertEqual(
            r?.parts,
            [
                .person(userId: "u1", name: "Ada"), .text(" and "),
                .person(userId: "u2", name: "Bo"),
                .text(" wrote over each other 4 times in 1 square in 9 Down."),
            ])
    }

    // MARK: - A pick the device cannot say is dropped whole

    private var good: EndgameSentence { s("silence.gap", ["span": duration(245)]) }

    func test_dropsOnAKeyItDoesNotKnow_thoughTheRestAreKnown() {
        XCTAssertNil(render([good, s("silence.unheard", [:])]))
        for key in ["silence", "constructor", "__proto__", "", "endgame.pick.silence.gap"] {
            XCTAssertNil(render([s(key, [:])]), key)
        }
    }

    func test_dropsOnAValueTypeItDoesNotKnow() {
        XCTAssertNil(
            render([good, s("silence.gap", ["span": .object(["fortnights": .number(2)])])]))
    }

    func test_dropsOnAValueWithNoMemberOrMoreThanOne() {
        XCTAssertNil(render([s("silence.gap", ["span": .object([:])])]))
        XCTAssertNil(
            render([
                s("silence.gap", ["span": .object(["duration": .number(4), "time": .number(4)])])
            ]))
    }

    func test_dropsOnAnArgumentTheMessageDeclaresAndTheSentenceLacks() {
        XCTAssertNil(render([s("opening.square", ["user": user("u1")])]))
    }

    func test_dropsOnAValueThatIsNotWhatItsTypeSays() {
        for span: EndgameJSON in [
            .object(["duration": .string("94")]), .object(["duration": .number(-1)]),
            .object(["duration": .number(.nan)]), .object(["duration": .bool(true)]),
        ] {
            XCTAssertNil(render([s("silence.gap", ["span": span])]))
        }
        XCTAssertNil(render([s("run.finished", ["count": count(1.5)])]))
        XCTAssertNil(render([s("run.finished", ["count": .object(["count": .bool(true)])])]))
        XCTAssertNil(
            render([s("opening.word", ["clue": clue(2, "diagonal"), "time": time(3)])]))
    }

    func test_dropsOnWordsWhereTheMessageWantsANumber_orTheOtherWay() {
        XCTAssertNil(render([s("run.finished", ["count": user("u1")])]))
        XCTAssertNil(render([s("silence.gap", ["span": count(3)])]))
    }

    func test_keepsAKindOrSlotItHasNeverHeardOf_whenItKnowsTheKeys() {
        let r = EndgameSentences.render(
            pick([good], kind: "eclipse", slot: "weather"), nameOf: nameOf)
        XCTAssertEqual(r?.text, "Nobody typed for 4:05.")
    }

    func test_keepsAnArgumentTheMessageDoesNotUse() {
        XCTAssertEqual(
            render([s("silence.gap", ["span": duration(245), "later": count(2)])])?.text,
            "Nobody typed for 4:05.")
    }

    func test_aPickWithNoSentenceHasNothingToSayAndIsDropped() {
        XCTAssertNil(render([]))
    }

    func test_renderPicksKeepsTheOrderSentAndDropsOnlyWhatItCannotSay() {
        let picks = [
            pick([good]), pick([s("nope", [:])]),
            pick([s("run.finished", ["count": count(2)])]),
        ]
        XCTAssertEqual(
            EndgameSentences.renderAll(picks, nameOf: nameOf).map(\.text),
            ["Nobody typed for 4:05.", "That finished 2 words."])
    }
}
