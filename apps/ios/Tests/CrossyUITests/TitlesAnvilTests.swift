#if DEBUG
import CrossyCopy
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The titles reveal's Anvil on a phone (debug only), the twin of the web prototype's 1b.1
// (apps/web/src/demo/reveal: sequence.ts, arrive.ts, moment.ts, tree.test.ts). Written before
// TitlesAnvil.swift.
//
// One title is a delayed reveal: the title, read; the deed, its squares replaying in neutral ink;
// a held beat; then the name in the person's colour. Nothing before the name says who. The title
// lands big (a drop, a slight overshoot, the board flinches once), holds at least a second, and
// settles into the band in at most 600 ms as the deed's squares replay. Solo flips it and keeps
// its title big. Every title gets the same steps (ENDGAME-SURFACE.md rule 19).

final class TitlesAnvilTests: XCTestCase {
    private typealias A = TitlesAnvil

    private var groupRooms: [TitlesProto.Room] { TitlesProtoFixtures.rooms.filter { !$0.isSolo } }
    private var soloRoom: TitlesProto.Room { TitlesProtoFixtures.room("solo-daily")! }
    private var five: TitlesProto.Room { TitlesProtoFixtures.room("five-quick")! }

    private func reveals(_ seq: A.Sequence) -> [A.Card] { seq.cards.filter { $0.kind == .reveal } }

    // MARK: - 1b's steps and timings

    func test_INV19_everyTitleGetsTheSameStepsAndTimingsAsTheWeb1b() {
        for room in groupRooms {
            let seq = A.sequence(room: room, beat: A.Timing.beat)
            XCTAssertFalse(seq.solo, room.key)
            XCTAssertEqual(seq.cards.first?.start ?? 0, A.Timing.first, accuracy: 1e-9, room.key)
            XCTAssertEqual(A.Timing.first, 0.8 + 2.75 + 1.5, accuracy: 1e-9)
            for card in reveals(seq) {
                XCTAssertEqual(card.steps.map(\.step), [.title, .deed, .beat, .name], room.key)
                let span = { (s: A.Step) in card.step(s)!.end - card.step(s)!.start }
                XCTAssertEqual(span(.title), A.readFor(card.title), accuracy: 1e-6)
                XCTAssertEqual(span(.deed), A.readFor(card.deed), accuracy: 1e-6)
                XCTAssertEqual(span(.beat), 1, accuracy: 1e-6)
                XCTAssertEqual(span(.name), 1.5, accuracy: 1e-6)
            }
            for (a, b) in zip(seq.cards, seq.cards.dropFirst()) {
                XCTAssertEqual(b.start, a.end + A.Timing.gap, accuracy: 1e-6, room.key)
            }
        }
    }

    func test_aLineStandsItsReadingTime() {
        // 0.5 s to find it and 2.8 words a second, held between 1.6 and 4.5 s.
        XCTAssertEqual(A.readFor("The saboteur"), 1.6, accuracy: 1e-9)
        XCTAssertEqual(
            A.readFor("They fixed three wrong letters in 23 Down."), 0.5 + 8 / 2.8, accuracy: 1e-9)
        XCTAssertEqual(A.readFor(Array(repeating: "w", count: 40).joined(separator: " ")), 4.5)
        XCTAssertEqual(A.readFor(nil), 1.6)
    }

    func test_laterAloneTheBeatIsShorter() {
        let seq = A.sequence(room: five, beat: A.Scene.later.beat)
        XCTAssertEqual(A.Scene.later.beat, 0.4, accuracy: 1e-9)
        for card in reveals(seq) {
            XCTAssertEqual(card.step(.beat)!.end - card.step(.beat)!.start, 0.4, accuracy: 1e-6)
        }
    }

    func test_INV19_titlesPlayInTheServersOrder_theRarestLast_neverResorted() {
        for room in TitlesProtoFixtures.rooms {
            let seq = A.sequence(room: room, beat: A.Timing.beat)
            XCTAssertEqual(
                reveals(seq).map(\.title), room.titles.reveal.map { TitlesProtoWords.say($0.name) },
                room.key)
            XCTAssertEqual(reveals(seq).map(\.userIds), room.titles.reveal.map(\.userIds), room.key)
            XCTAssertEqual(
                reveals(seq).map(\.shared), room.titles.reveal.map { $0.userIds.count > 1 }, room.key)
        }
    }

    func test_theRoomEndsOnTheClosingLineFromTheCatalog_noRoomTitleAndNoBows() {
        let seq = A.sequence(room: five, beat: 1)
        let tail = seq.cards.drop { $0.kind == .reveal }.map(\.kind)
        XCTAssertEqual(tail, [.closing])
        XCTAssertEqual(seq.cards.last?.title, Copy.endgame.reveal.closing.room)
        XCTAssertEqual(seq.cards.last?.userIds, five.people.map(\.userId))
        XCTAssertGreaterThan(seq.restAt, seq.cards.last!.end)
    }

    func test_aRoomThatEarnedNoTitleClosesOnEveryoneWithNothingBefore() {
        let seq = A.sequence(
            TitlesProto.Titles(reveal: []), members: ["a", "b"], nameOf: { $0 },
            say: TitlesProtoWords.say, beat: 1)
        XCTAssertEqual(seq.cards.map(\.kind), [.closing])
    }

    // MARK: - The room's moment: it names nobody

    private var roomMoments: [(TitlesProto.Room, A.Sequence, A.Card)] {
        groupRooms.flatMap { room -> [(TitlesProto.Room, A.Sequence, A.Card)] in
            let seq = A.sequence(room: room, beat: 1)
            return reveals(seq).filter { $0.userIds.isEmpty }.map { (room, seq, $0) }
        }
    }

    func test_INV19_theRoomsMomentGetsTheSameStepsAndNamesNobody() {
        XCTAssertFalse(roomMoments.isEmpty)
        for (room, _, card) in roomMoments {
            XCTAssertEqual(card.steps.map(\.step), [.title, .deed, .beat, .name], room.key)
            XCTAssertFalse(card.shared, room.key)
        }
    }

    func test_theRoomsMomentBuzzesNobodyAndWashesNoScreen_theWholeCastStandsAtItsLanding() {
        for (room, seq, card) in roomMoments {
            let beat = (card.step(.beat)!.start + card.step(.beat)!.end) / 2
            let landed = card.step(.name)!.start + 1
            for p in room.people {
                for scene in [A.Scene.tv, .remote] {
                    XCTAssertFalse(A.view(scene, seq: seq, t: beat, owner: p.userId).buzz, room.key)
                    XCTAssertFalse(A.view(scene, seq: seq, t: landed, owner: p.userId).mine, room.key)
                }
            }
            for reduced in [false, true] {
                let face = A.faceLight(seq: seq, pos: A.position(seq, at: landed), t: landed, reduced: reduced)
                for p in room.people { XCTAssertEqual(face(p.userId), 1, accuracy: 1e-6, room.key) }
            }
            XCTAssertEqual(A.named(card, members: room.people.map(\.userId)), room.people.map(\.userId))
            // Its squares light no one's colour.
            let light = A.light(
                seq: seq, room: room, pos: A.position(seq, at: landed), t: landed, reduced: false, dim: 0.84)
            for cell in card.cells { XCTAssertNil(light(cell).who, room.key) }
        }
    }

    func test_soloFlipsItAndClosesOnItsOwnLine() {
        let seq = A.sequence(room: soloRoom, beat: A.Scene.solo.beat)
        XCTAssertTrue(seq.solo)
        for card in reveals(seq) {
            XCTAssertEqual(card.steps.map(\.step), [.deed, .beat, .title])
            let title = card.step(.title)!
            XCTAssertGreaterThanOrEqual(title.end - title.start, 1.5 - 1e-9)
            // Solo keeps its title big: the title is the reveal, so it never settles.
            XCTAssertNil(A.settleAt(card, solo: true))
        }
        XCTAssertEqual(seq.cards.last?.kind, .closing)
        XCTAssertEqual(seq.cards.last?.title, Copy.endgame.reveal.closing.solo)
    }

    // MARK: - The anvil: lands, holds, settles

    func test_theAnvilLandsInsideTheTitleStepAndSettlesWithTheDeedInBudget() {
        for room in groupRooms {
            for card in reveals(A.sequence(room: room, beat: 1)) {
                let title = card.step(.title)!
                let deed = card.step(.deed)!
                let settle = A.settleAt(card, solo: false)!
                XCTAssertEqual(card.start + settle, deed.start, accuracy: 1e-6)
                XCTAssertLessThan(title.start + A.stillAt, title.end)
                XCTAssertLessThanOrEqual(card.start + settle + A.settleBudget, deed.end + 1e-9)
                // It holds still at least a second before it settles.
                XCTAssertGreaterThanOrEqual(
                    settle - (title.start - card.start + A.stillAt), 1 - 1e-9, room.key)
            }
        }
    }

    func test_theTitleDropsFromAboveOvershootsSlightlyAndTheBoardFlinchesOnce() {
        let settle = 1.6
        var drops: [Double] = []
        var flinches: [Double] = []
        for i in 0...160 {
            let s = Double(i) / 100
            let p = A.pose(since: s, titleAt: 0, settle: settle, reduced: false)
            drops.append(p.drop)
            flinches.append(p.flinch)
            XCTAssertEqual(p.big, 1, "big until the settle")
        }
        // Falls from above, hits at the impact, overshoots a little past the floor, stops dead.
        XCTAssertLessThan(drops[0], -0.5)
        XCTAssertLessThan(drops[20], 0)
        let over = drops.max()!
        XCTAssertGreaterThan(over, 0)
        XCTAssertLessThanOrEqual(over, 0.02)
        XCTAssertEqual(A.pose(since: A.stillAt, titleAt: 0, settle: settle, reduced: false).drop, 0)
        XCTAssertEqual(A.pose(since: 1.2, titleAt: 0, settle: settle, reduced: false).drop, 0)
        // One flinch: the board moves after the impact, once, and is still again.
        var rises = 0
        for (a, b) in zip(flinches, flinches.dropFirst()) where a == 0 && b > 0 { rises += 1 }
        XCTAssertEqual(rises, 1)
        XCTAssertEqual(flinches[Int(A.impact * 100) - 1], 0)
        XCTAssertEqual(flinches[100], 0)
    }

    func test_theSettleTakesAtMost600msMovingAndUnderReduceMotionAndIsStillAfter() {
        let settle = 1.6
        for reduced in [false, true] {
            let before = A.pose(since: settle - 0.001, titleAt: 0, settle: settle, reduced: reduced)
            XCTAssertEqual(before.big, 1)
            XCTAssertEqual(before.cross, 0)
            let mid = A.pose(since: settle + 0.3, titleAt: 0, settle: settle, reduced: reduced)
            let moved = reduced ? mid.cross : 1 - mid.big
            XCTAssertGreaterThan(moved, 0)
            XCTAssertLessThan(moved, 1)
            for after in [0, 0.2, 2, 9].map({ settle + A.settleBudget + $0 }) {
                XCTAssertEqual(
                    A.pose(since: after, titleAt: 0, settle: settle, reduced: reduced), A.Pose.band)
            }
        }
    }

    func test_reduceMotionHasNoDropOvershootOrFlinch_theTitleIsSimplyThereBig() {
        for s in [0, 0.1, 0.3, 0.34, 0.4, 0.5, 1, 1.59] {
            let p = A.pose(since: s, titleAt: 0, settle: 1.6, reduced: true)
            XCTAssertEqual(p.big, 1)
            XCTAssertEqual(p.opacity, 1)
            XCTAssertEqual(p.drop, 0)
            XCTAssertEqual(p.sx, 1)
            XCTAssertEqual(p.sy, 1)
            XCTAssertEqual(p.flinch, 0)
        }
    }

    // MARK: - Nothing before the name says who

    func test_nobodysColourShowsBeforeTheName_onTheBoardOrTheFaces() {
        var leaks: [String] = []
        for room in groupRooms {
            let seq = A.sequence(room: room, beat: 1)
            for reduced in [false, true] {
                for card in reveals(seq) {
                    let name = card.step(.name)!.start
                    var t = card.start - 0.2
                    while t < name {
                        defer { t += 0.05 }
                        let pos = A.position(seq, at: t)
                        // In the previous card's gap its own name may still be fading: after its name.
                        guard pos.card == card else { continue }
                        let light = A.light(seq: seq, room: room, pos: pos, t: t, reduced: reduced, dim: 0.84)
                        for cell in 0..<(room.rows * room.cols) where light(cell).who != nil || light(cell).tint != 0 {
                            leaks.append("\(room.key) cell \(cell) at \(t)")
                        }
                        let face = A.faceLight(seq: seq, pos: pos, t: t, reduced: reduced)
                        for p in room.people where face(p.userId) != 0 {
                            leaks.append("\(p.name)'s face at \(t)")
                        }
                        for p in room.people where A.view(.remote, seq: seq, t: t, owner: p.userId).mine {
                            leaks.append("\(p.name)'s screen at \(t)")
                        }
                    }
                }
            }
        }
        XCTAssertEqual(leaks, [])
    }

    func test_theFacesStayDarkThroughTheFinish() {
        let seq = A.sequence(room: five, beat: 1)
        var t = 0.0
        while t < seq.cards[0].start {
            let face = A.faceLight(seq: seq, pos: A.position(seq, at: t), t: t, reduced: false)
            for p in five.people { XCTAssertEqual(face(p.userId), 0) }
            t += 0.1
        }
    }

    func test_theNameFloodsTheDeedsSquaresInTheNamedPersonsColour() {
        let seq = A.sequence(room: five, beat: 1)
        let card = reveals(seq).first { !$0.shared }!
        let t = card.step(.name)!.start + 1
        let light = A.light(
            seq: seq, room: five, pos: A.position(seq, at: t), t: t, reduced: false, dim: 0.84)
        for cell in card.cells {
            XCTAssertEqual(light(cell).who, card.userIds[0])
            XCTAssertEqual(light(cell).tint, 1, accuracy: 1e-6)
        }
    }

    // MARK: - Scenes, the buzz and Next

    func test_theBuzzIsPrivateInTheBeatAndNeverLaterOrAlone() {
        let seq = A.sequence(room: five, beat: 1)
        let card = reveals(seq).first { !$0.shared }!
        let who = card.userIds[0]
        let other = five.people.first { $0.userId != who }!.userId
        let beat = (card.step(.beat)!.start + card.step(.beat)!.end) / 2
        let name = card.step(.name)!.start + 0.5
        for scene in [A.Scene.tv, .remote] {
            XCTAssertTrue(A.view(scene, seq: seq, t: beat, owner: who).buzz)
            XCTAssertFalse(A.view(scene, seq: seq, t: beat, owner: other).buzz)
            XCTAssertFalse(A.view(scene, seq: seq, t: beat, owner: who).mine)
            XCTAssertTrue(A.view(scene, seq: seq, t: name, owner: who).mine)
            XCTAssertFalse(A.view(scene, seq: seq, t: name, owner: other).mine)
        }
        XCTAssertFalse(A.view(.later, seq: seq, t: beat, owner: who).buzz)
        XCTAssertTrue(A.Scene.tv.quiet)
        XCTAssertFalse(A.Scene.remote.quiet)
    }

    func test_nextMovesTheClockToTheNextStepThenTheNextCardThenTheRest() {
        let seq = A.sequence(room: five, beat: 1)
        let card = seq.cards[0]
        XCTAssertEqual(A.next(seq, after: card.start + 0.1), card.step(.deed)!.start, accuracy: 1e-9)
        XCTAssertEqual(A.next(seq, after: card.step(.name)!.start), seq.cards[1].start, accuracy: 1e-9)
        XCTAssertEqual(A.next(seq, after: seq.cards.last!.start + 0.01), seq.restAt, accuracy: 1e-9)
        XCTAssertEqual(A.next(seq, after: seq.restAt + 3), seq.restAt + 3)
    }

    // MARK: - The lab's choices

    func test_facesAreOffByDefault() {
        let empty = UserDefaults(suiteName: "TitlesAnvilTests.empty")!
        empty.removePersistentDomain(forName: "TitlesAnvilTests.empty")
        XCTAssertFalse(A.Options.read(empty).faces)
        XCTAssertEqual(A.Options.read(empty).scene, .remote)
        let on = UserDefaults(suiteName: "TitlesAnvilTests.on")!
        on.set(true, forKey: "titlesFaces")
        on.set("tv", forKey: "titlesScene")
        XCTAssertTrue(A.Options.read(on).faces)
        XCTAssertEqual(A.Options.read(on).scene, .tv)
        on.removePersistentDomain(forName: "TitlesAnvilTests.on")
    }
}

// MARK: - Durations: vectors/endgame/titles/durations.json

final class TitlesDurationsVectorTests: XCTestCase {
    private static let vector: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/endgame/titles/durations.json")

    private struct Case: Decodable {
        let seconds: Double
        let unit: String
        let amount: Int
    }

    private func cases() throws -> [Case] {
        struct File: Decodable { let cases: [Case] }
        return try JSONDecoder().decode(File.self, from: Data(contentsOf: Self.vector)).cases
    }

    func test_vectors_everySpanRoundsToItsUnitAndAmount() throws {
        let all = try cases()
        XCTAssertFalse(all.isEmpty)
        for c in all {
            let span = TitlesProtoWords.span(c.seconds)
            XCTAssertEqual(span.unit.rawValue, c.unit, "\(c.seconds)")
            XCTAssertEqual(span.amount, c.amount, "\(c.seconds)")
        }
    }

    func test_vectors_aSpanAndAMomentAreSaidInRoundedProse() throws {
        let words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
        for c in try cases() {
            let amount = c.amount < 10 ? words[c.amount] : String(c.amount)
            let span =
                c.unit == "underSecond"
                ? "under a second" : "\(amount) \(c.unit)\(c.amount == 1 ? "" : "s")"
            XCTAssertEqual(TitlesProtoWords.duration(c.seconds), span, "\(c.seconds)")
            let check = EndgameSentence(
                key: "credit.calledCheck",
                args: [
                    "time": .object(["time": .number(c.seconds)]),
                    "count": .object(["count": .number(3)]),
                    "amount": .object(["numeral": .number(3)]),
                ])
            XCTAssertEqual(
                TitlesProtoWords.say(check),
                "They asked for a check \(span) in. It caught three wrong squares.")
        }
    }
}
#endif
