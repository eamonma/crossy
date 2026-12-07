import CrossyCopy
import Foundation
import XCTest

@testable import CrossyUI

// The Titles display table's contract (design/post-game/TITLES.md; PROTOCOL.md §12 titles row):
// the wire's {userId, title, evidence} resolves to render-ready cards, an unknown key from a
// newer server is dropped (the MUST-ignore rule, how the ladder grows without client lockstep),
// and each title reads its label and its whole detail message from copy/titles.yaml through
// Copy.titles. Evidence feeds the message per rung: a count, clock digits for the two
// whole-seconds rungs, nothing for the two fixed lines, and a counted rung with no number drops
// its line. Asserted against the accessors, never their English; the labels' English is held
// to vectors/analysis/title-labels.json by TitleLabelsVectorTests.

final class TitleLadderTests: XCTestCase {
    private func card(_ key: String, _ evidence: Int?, userId: String = "u1") -> TitleCard? {
        TitleLadder.card(for: RoomTitle(userId: userId, key: key, evidence: evidence))
    }

    /// The catalog message each wire key reads, written out once per key (the change list's
    /// titles table). A ladder key with no row here fails the sweep below, so a new title
    /// cannot fall through to someone else's words or to none.
    private func expected(_ key: String, _ e: Int?) -> (label: String, detail: String?)? {
        typealias T = Copy.titles
        let clock = { (s: Int) in CrossyUI.formatMSS(Double(s)) }
        switch key {
        case "saboteur": return (T.saboteur.label, e.map { T.saboteur.detail(count: $0) })
        case "one-hit-wonder": return (T.oneHitWonder.label, T.oneHitWonder.detail)
        case "ice-breaker":
            return (T.iceBreaker.label, e.map { T.iceBreaker.detail(time: clock($0)) })
        case "bullseye": return (T.bullseye.label, e.map { T.bullseye.detail(count: $0) })
        case "headliner": return (T.headliner.label, e.map { T.headliner.detail(count: $0) })
        case "sprinter":
            return (T.sprinter.label, e.map { T.sprinter.detail(count: $0, seconds: 30) })
        case "meddler": return (T.meddler.label, e.map { T.meddler.detail(count: $0) })
        case "marathoner":
            return (
                T.marathoner.label,
                e.map { $0 == 2 ? T.marathoner.detailBoth : T.marathoner.detail(count: $0) }
            )
        case "quick-starter":
            return (T.quickStarter.label, e.map { T.quickStarter.detail(count: $0) })
        case "closer": return (T.closer.label, e.map { T.closer.detail(count: $0) })
        case "specialist": return (T.specialist.label, e.map { T.specialist.detail(count: $0) })
        case "long-hauler":
            return (T.longHauler.label, e.map { T.longHauler.detail(time: clock($0)) })
        case "wanderer": return (T.wanderer.label, T.wanderer.detail)
        case "scribbler": return (T.scribbler.label, e.map { T.scribbler.detail(count: $0) })
        case "collector": return (T.collector.label, e.map { T.collector.detail(count: $0) })
        case "workhorse": return (T.workhorse.label, e.map { T.workhorse.detail(count: $0) })
        default: return nil
        }
    }

    // MARK: - Coverage (the pinned ladder)

    func test_ladderCoversExactlyTheSixteenPinnedKeys_inLadderRankOrder() {
        // The TITLES.md ladder table, rank order: exactly the engine TITLE_LADDER's keys, no
        // more, no fewer (v1's fifteen plus the D29 fast-follow's marathoner at rank 8).
        XCTAssertEqual(
            TitleLadder.keys,
            [
                "saboteur", "one-hit-wonder", "ice-breaker", "bullseye", "headliner",
                "sprinter", "meddler", "marathoner", "quick-starter", "closer",
                "specialist", "long-hauler", "wanderer", "scribbler", "collector",
                "workhorse",
            ])
        XCTAssertEqual(TitleLadder.keys, TitleKey.allCases.map(\.rawValue))
    }

    // Every title, with a count of 1, 2 and many and each clock span, reads its own label and
    // its own whole detail message, and no two titles share either.
    func test_everyTitleReadsItsOwnCatalogMessages_copyCatalog() {
        let evidence: [Int?] = [nil, 0, 1, 2, 3, 7, 59, 240, 1572, 3700]
        for key in TitleLadder.keys {
            XCTAssertNotNil(expected(key, 1), "\(key) has no catalog row in this test")
            for e in evidence {
                let resolved = card(key, e)
                XCTAssertEqual(resolved?.label, expected(key, e)?.label, "\(key) e=\(String(describing: e))")
                XCTAssertEqual(
                    resolved?.detail, expected(key, e)?.detail ?? nil,
                    "\(key) e=\(String(describing: e))")
            }
        }
        let labels = TitleLadder.keys.compactMap { card($0, 7)?.label }
        XCTAssertEqual(Set(labels).count, TitleLadder.keys.count, "a label is shared")
        let details = TitleLadder.keys.compactMap { card($0, 7)?.detail }
        XCTAssertEqual(Set(details).count, TitleLadder.keys.count, "a detail is shared")
    }

    // MARK: - Evidence semantics (TITLES.md ladder table)

    // A count drives the plural: one and two read different forms of the same message.
    func test_countRungsTakeTheCountAsTheirPlural_copyCatalog() {
        for key in ["saboteur", "bullseye", "sprinter", "meddler", "quick-starter", "closer",
            "specialist", "scribbler", "collector", "workhorse"]
        {
            XCTAssertNotEqual(card(key, 1)?.detail, card(key, 2)?.detail, key)
        }
    }

    // The marathoner's evidence is the sitting count, floored at 2 by its gate (TITLES.md rank
    // 8): two reads "both", its own message; three and more read the counted one.
    func test_marathonerReadsBothForTwoSittings_copyCatalog() {
        XCTAssertEqual(card("marathoner", 2)?.detail, Copy.titles.marathoner.detailBoth)
        XCTAssertEqual(card("marathoner", 3)?.detail, Copy.titles.marathoner.detail(count: 3))
        XCTAssertEqual(card("marathoner", 5)?.detail, Copy.titles.marathoner.detail(count: 5))
    }

    // The two whole-seconds rungs pass clock digits (formatMSS: floored, hours split out past
    // sixty minutes) as the message's time, the same digits the panel's headline shows.
    func test_wholeSecondsRungsPassClockDigits_iceBreakerStallAndLongHaulerSpan() {
        XCTAssertEqual(card("ice-breaker", 240)?.detail, Copy.titles.iceBreaker.detail(time: "4:00"))
        XCTAssertEqual(card("ice-breaker", 150)?.detail, Copy.titles.iceBreaker.detail(time: "2:30"))
        XCTAssertEqual(card("long-hauler", 1572)?.detail, Copy.titles.longHauler.detail(time: "26:12"))
        // A floor rung can land on a single-fill solver whose span is 0 (the TITLES.md
        // coverage rule), and a multi-sitting span can cross an hour.
        XCTAssertEqual(card("long-hauler", 0)?.detail, Copy.titles.longHauler.detail(time: "0:00"))
        XCTAssertEqual(
            card("long-hauler", 3700)?.detail, Copy.titles.longHauler.detail(time: "1:01:40"))
    }

    // The sprinter's window is the engine's BURST_WINDOW_MS in whole seconds; read from the
    // engine's source so the two cannot drift.
    func test_sprinterWindowIsTheEngineBurstWindow_copyCatalog() throws {
        let source = try String(
            contentsOf: URL(fileURLWithPath: #filePath)
                .deletingLastPathComponent()  // CrossyUITests
                .deletingLastPathComponent()  // Tests
                .deletingLastPathComponent()  // apps/ios
                .deletingLastPathComponent()  // apps
                .deletingLastPathComponent()  // repo root
                .appendingPathComponent("packages/engine/src/analysis.ts"),
            encoding: .utf8)
        let match = try XCTUnwrap(
            source.range(
                of: #"BURST_WINDOW_MS = [0-9_]+;"#, options: .regularExpression))
        let digits = source[match].filter(\.isNumber)
        XCTAssertEqual(Int(digits), TitleLadder.sprinterWindowSeconds * 1000)
        XCTAssertEqual(
            card("sprinter", 9)?.detail,
            Copy.titles.sprinter.detail(count: 9, seconds: TitleLadder.sprinterWindowSeconds))
    }

    func test_nullEvidenceOnANumericRungDropsTheLine_neverPrintsABlank() {
        // null in, null out; the card still renders label + name.
        let resolved = card("saboteur", nil)
        XCTAssertEqual(resolved?.label, Copy.titles.saboteur.label)
        XCTAssertNil(resolved?.detail, "a missing number drops the line")
    }

    func test_noEvidenceRungsCarryTheirFixedLine_whateverTheWireSays() {
        // The two no-evidence rungs read the same off null or an unexpected number: their claim
        // is the whole line.
        XCTAssertEqual(card("one-hit-wonder", nil)?.detail, Copy.titles.oneHitWonder.detail)
        XCTAssertEqual(card("one-hit-wonder", 3)?.detail, Copy.titles.oneHitWonder.detail)
        XCTAssertEqual(card("wanderer", nil)?.detail, Copy.titles.wanderer.detail)
        XCTAssertEqual(card("wanderer", 12)?.detail, Copy.titles.wanderer.detail)
    }

    // MARK: - Forward compatibility (PROTOCOL §12: a client MUST ignore an unknown key)

    func test_unknownTitleKeyResolvesToNoCard_protocolSection12MustIgnore() {
        // A newer server's ladder grew (as it did with marathoner, once this test's own
        // unknown example): the older client drops the award and keeps the rest, never a crash
        // and never a placeholder.
        XCTAssertNil(card("night-owl", 5))
        XCTAssertNil(card("not-a-title", nil))
        XCTAssertNil(card("", 1))
        // The camel-cased catalog name is not a wire key.
        XCTAssertNil(card("oneHitWonder", nil))
        // The panel's exact derivation: compactMap keeps the known awards in wire order.
        let titles = [
            RoomTitle(userId: "u-noor", key: "night-owl", evidence: 5),
            RoomTitle(userId: "me", key: "workhorse", evidence: 12),
            RoomTitle(userId: "u-jia", key: "not-a-title", evidence: nil),
        ]
        XCTAssertEqual(titles.compactMap(TitleLadder.card(for:)).map(\.userId), ["me"])
    }

    func test_emptyTitlesYieldNoCards_theSoloRuleRendersNoSection() {
        // A solo solve (or an older API) ships no titles; the panel gates its "Titles" header
        // on the resolved cards, so no card means no section, never an empty box.
        XCTAssertEqual([RoomTitle]().compactMap(TitleLadder.card(for:)), [])
    }

    func test_cardsKeepTheWireOrder_ladderRankNeverReordered() {
        // The server orders by ladder rank; reordering client-side would fork the platforms'
        // surfaces (titlesReadout.ts carries the same rule).
        let titles = [
            RoomTitle(userId: "b", key: "workhorse", evidence: 42),
            RoomTitle(userId: "a", key: "saboteur", evidence: 7),
        ]
        XCTAssertEqual(
            titles.compactMap(TitleLadder.card(for:)).map(\.userId), ["b", "a"],
            "wire order rides through, whatever the keys' ladder ranks")
    }
}
