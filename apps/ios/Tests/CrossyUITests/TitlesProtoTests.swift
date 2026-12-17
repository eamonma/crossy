#if DEBUG
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The titles prototype (debug only): the order the credits run in and how long each one stands.
// Rooms may be compared, people never (ENDGAME-SURFACE.md rule 19), so the order is the moment
// each act happened, never a count; and a line is never cut short of its reading time (rules 5
// and 25).

final class TitlesProtoTests: XCTestCase {
    private func sentence(_ key: String, _ args: [String: EndgameJSON] = [:]) -> EndgameSentence {
        EndgameSentence(key: key, args: args)
    }

    private func credit(_ user: String, at: Double, count: Int) -> TitlesProto.Credit {
        TitlesProto.Credit(
            userId: user, kind: "took-region", atSeconds: at, cells: [0],
            name: sentence("name.tookRegion.a", ["region": .object(["region": .string("south")])]),
            detail: sentence(
                "credit.tookRegion",
                [
                    "count": .object(["count": .number(Double(count))]),
                    "amount": .object(["numeral": .number(Double(count))]),
                ]))
    }

    private func shared(at: Double) -> TitlesProto.Shared {
        TitlesProto.Shared(
            kind: "last-two", userIds: ["a", "b"], atSeconds: at, cells: [1],
            name: sentence("name.lastTwo.a"), detail: sentence("shared.lastTwo"))
    }

    private var roomTitle: TitlesProto.RoomTitle {
        TitlesProto.RoomTitle(
            kind: "intermission", atSeconds: 10, cells: [],
            name: sentence("room.intermission", ["count": .object(["count": .number(14)])]),
            detail: sentence("room.intermissionDetail", ["span": .object(["duration": .number(51728)])]))
    }

    // MARK: - The bill

    func test_INV19_creditsRunInTheOrderTheirActsHappenedNeverByCount() {
        // The biggest count first in the body, and the smallest last in time: the order is time.
        let titles = TitlesProto.Titles(
            credits: [
                credit("a", at: 300, count: 3), credit("b", at: 100, count: 40),
                credit("c", at: 200, count: 1),
            ],
            shared: [], bows: [], room: nil)
        XCTAssertEqual(
            TitlesProtoBill.cards(titles, roomAt: .last),
            [.credit(1), .credit(2), .credit(0)])
    }

    func test_INV19_sharedCreditsFollowThePeopleAndTheBowsFollowThem() {
        let titles = TitlesProto.Titles(
            credits: [credit("a", at: 50, count: 5), credit("b", at: 10, count: 5)],
            shared: [shared(at: 400), shared(at: 20)], bows: ["w", "x"], room: roomTitle)
        XCTAssertEqual(
            TitlesProtoBill.cards(titles, roomAt: .last),
            [.credit(1), .credit(0), .shared(1), .shared(0), .bows, .room])
        XCTAssertEqual(
            TitlesProtoBill.cards(titles, roomAt: .first),
            [.room, .credit(1), .credit(0), .shared(1), .shared(0), .bows])
    }

    func test_aRoomWithNoRoomTitleAndNoBowsHasNoCardForEither() {
        let titles = TitlesProto.Titles(
            credits: [credit("a", at: 5, count: 5)], shared: [], bows: [], room: nil)
        XCTAssertEqual(TitlesProtoBill.cards(titles, roomAt: .first), [.credit(0)])
    }

    func test_twoActsAtOneMomentKeepTheOrderTheServerSent() {
        let titles = TitlesProto.Titles(
            credits: [credit("a", at: 90, count: 5), credit("b", at: 90, count: 50)],
            shared: [], bows: [], room: nil)
        XCTAssertEqual(TitlesProtoBill.cards(titles, roomAt: .last), [.credit(0), .credit(1)])
    }

    // MARK: - The reel

    func test_eachCardStandsItsReadingTimeBetweenTheFloorAndTheCeiling() {
        // 0.5 s to find it and 2.8 words a second, held between 1.6 and 4.5 s.
        let nine = "Bea Mayor of the southeast Solved 17 squares there."
        let one = "Wren"
        let thirty = Array(repeating: "word", count: 30).joined(separator: " ")
        let slots = TitlesProtoReel.schedule(lines: [nine, one, thirty], gap: 0.5)
        XCTAssertEqual(slots.count, 3)
        XCTAssertEqual(slots[0].start, 0, accuracy: 1e-9)
        XCTAssertEqual(slots[0].stand, 0.5 + 9 / 2.8, accuracy: 1e-9)
        XCTAssertEqual(slots[1].start, 0.5 + 9 / 2.8 + 0.5, accuracy: 1e-9)
        XCTAssertEqual(slots[1].stand, 1.6, accuracy: 1e-9)
        XCTAssertEqual(slots[2].start, slots[1].start + 1.6 + 0.5, accuracy: 1e-9)
        XCTAssertEqual(slots[2].stand, 4.5, accuracy: 1e-9)
    }

    func test_theReelSaysWhichCardIsUpAtAMomentAndNeverCutsOneShort() {
        let slots = TitlesProtoReel.schedule(lines: ["a b c d e f", "g"], gap: 0.4)
        XCTAssertEqual(TitlesProtoReel.up(at: 0, slots), 0)
        XCTAssertEqual(TitlesProtoReel.up(at: slots[0].stand - 0.01, slots), 0)
        // Between two cards the earlier one is still the one up: the change is a cross-fade.
        XCTAssertEqual(TitlesProtoReel.up(at: slots[0].stand + 0.2, slots), 0)
        XCTAssertEqual(TitlesProtoReel.up(at: slots[1].start, slots), 1)
        // The last card holds once it is up.
        XCTAssertEqual(TitlesProtoReel.up(at: 999, slots), 1)
        XCTAssertNil(TitlesProtoReel.up(at: -1, slots))
    }

    // MARK: - The words

    func test_aTitleIsSaidFromTheCatalogWithItsRegionAndItsNumeral() {
        let c = credit("a", at: 1, count: 3)
        XCTAssertEqual(TitlesProtoWords.say(c.name), "Mayor of the south end")
        XCTAssertEqual(TitlesProtoWords.say(c.detail), "They solved three squares there.")
        XCTAssertEqual(
            TitlesProtoWords.say(credit("a", at: 1, count: 18).detail), "They solved 18 squares there.")
        XCTAssertEqual(TitlesProtoWords.say(roomTitle.name), "The 14-Hour Intermission")
        XCTAssertEqual(TitlesProtoWords.say(roomTitle.detail), "We took a break for 14 hours.")
    }

    func test_aLineThisBuildCannotSayIsNil() {
        XCTAssertNil(TitlesProtoWords.say(sentence("name.notAKind.a")))
        XCTAssertNil(
            TitlesProtoWords.say(
                sentence("name.tookRegion.a", ["region": .object(["region": .string("moon")])])))
        XCTAssertNil(TitlesProtoWords.say(sentence("credit.tookRegion", [:])))
    }

    func test_theWireBodyReadsWithEveryKindItCarries() throws {
        let body = """
            {"credits":[{"userId":"u1","kind":"fixed","atSeconds":12.5,"cells":[3,4],
              "name":{"key":"name.fixed.a","args":{}},
              "detail":{"key":"credit.fixedIn","args":{"count":{"count":3},"amount":{"numeral":3},
                "clue":{"clue":{"number":23,"direction":"down"}}}}}],
             "shared":[{"kind":"last-two","userIds":["u1","u2"],"atSeconds":40,"cells":[9,8],
              "name":{"key":"name.lastTwo.b","args":{}},"detail":{"key":"shared.lastTwo","args":{}}}],
             "bows":["u3"],"room":null}
            """
        let titles = try XCTUnwrap(TitlesProtoWire.read(Data(body.utf8)))
        XCTAssertEqual(titles.credits.count, 1)
        XCTAssertEqual(titles.credits[0].cells, [3, 4])
        XCTAssertEqual(titles.shared[0].userIds, ["u1", "u2"])
        XCTAssertEqual(titles.bows, ["u3"])
        XCTAssertNil(titles.room)
        XCTAssertEqual(TitlesProtoWords.say(titles.credits[0].name), "The proofreader")
        XCTAssertEqual(
            TitlesProtoWords.say(titles.credits[0].detail), "They fixed three wrong letters in 23 Down.")
    }

    func test_everyFixtureRoomReadsAndSaysEveryLine() {
        let rooms = TitlesProtoFixtures.rooms
        XCTAssertEqual(rooms.count, 10)
        for room in rooms {
            let t = room.titles
            XCTAssertFalse(t.credits.isEmpty, room.key)
            for line in t.credits.flatMap({ [$0.name, $0.detail] })
                + t.shared.flatMap({ [$0.name, $0.detail] })
                + (t.room.map { [$0.name, $0.detail] } ?? [])
            {
                XCTAssertNotNil(TitlesProtoWords.say(line), "\(room.key) \(line.key)")
            }
        }
    }
}
#endif
