import CrossyProtocol
import Foundation
import XCTest

// The Slop answers (PROTOCOL.md section 12e), read as packages/protocol/src/slop/read.ts reads them.

final class SlopWireTests: XCTestCase {
    private static let mask = [
        "....#....", "....#....", "....#....", "........#", "###...###", "#........", "....#....", "....#....", "....#....",
    ]

    /// The example of section 12e, to change before it is read.
    private func wait(ask changes: [String: Any] = [:], _ more: [String: Any] = [:]) -> [String: Any] {
        let ask: [String: Any] = [
            "askId": "a1", "size": 9, "level": "medium", "askedAt": "2026-12-22T20:00:00.000Z",
            "usuallySeconds": 70, "state": "grid", "why": NSNull(), "ahead": 0,
            "words": "a pigeon's five year plan", "wordsPrivate": false, "namesSomeone": false,
            "title": "Coo d'État", "idea": "A pigeon with goals.", "turned": NSNull(),
            "tries": [["n": 6, "mask": Self.mask]], "mask": NSNull(), "entries": NSNull(),
        ]
        let room: [String: Any] = [
            "waitingRoomId": "w1", "link": "https://crossy.party/slop/AbCdEfGhIjKlMnOpQrSt_-", "host": "u-mara",
            "people": [["userId": "u-mara", "name": "Mara", "avatarUrl": NSNull(), "here": true, "start": 14]],
            "gameId": NSNull(),
        ]
        return room.merging(["ask": ask.merging(changes) { $1 }]) { $1 }.merging(more) { $1 }
    }
    private func read<T: Decodable>(_ type: T.Type = T.self, _ json: Any) throws -> T {
        try JSONDecoder().decode(type, from: JSONSerialization.data(withJSONObject: json))
    }

    func test_aWaitingRoom_readsEveryField_PROTOCOL12e() throws {
        let room = try read(SlopWait.self, wait())
        XCTAssertEqual(room.waitingRoomId, "w1")
        XCTAssertEqual(room.host, "u-mara")
        XCTAssertEqual(room.people, [SlopPerson(userId: "u-mara", name: "Mara", start: 14)])
        XCTAssertEqual(room.ask.usuallySeconds, 70)
        XCTAssertEqual(room.ask.state, .grid)
        XCTAssertEqual(room.ask.tries, [SlopTry(n: 6, mask: Self.mask)])
        XCTAssertNil(room.ask.mask)
        XCTAssertNil(room.gameId)
        XCTAssertEqual(SlopToken(link: room.link)?.value, "AbCdEfGhIjKlMnOpQrSt_-")
    }

    /// Nil for a room of no crew, and from a server from before crews could be asked.
    func test_aCrewsWaitingRoom_saysWhichCrew_PROTOCOL12d() throws {
        XCTAssertNil(try read(SlopWait.self, wait()).crew)
        XCTAssertNil(try read(SlopWait.self, wait(ask: [:], ["crew": NSNull()])).crew)
        let ivo: [String: Any] = [
            "userId": "ivo", "name": "Ivo", "avatarUrl": NSNull(), "slot": 3, "joinedAt": "2026-06-01T12:00:00.000Z",
            "asked": false,
        ]
        let crew: [String: Any] = ["crewId": "c1", "name": "Sunday crew", "people": [ivo]]
        let read = try XCTUnwrap(try read(SlopWait.self, wait(ask: [:], ["crew": crew])).crew)
        XCTAssertEqual(read.crewId, "c1")
        XCTAssertEqual(read.people.map(\.slot), [3])
    }

    func test_askingNamesACrewOnlyWhenThereIsOne_PROTOCOL12d() throws {
        func sent(_ crewId: String?) throws -> NSDictionary {
            let body = try JSONEncoder().encode(
                AskSlopRequest(words: "ham", size: 9, level: .easy, keepsWords: false, crewId: crewId))
            return try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? NSDictionary)
        }
        XCTAssertEqual(try sent("c1"), ["words": "ham", "size": 9, "level": "easy", "crewId": "c1"])
        XCTAssertEqual(try sent(nil), ["words": "ham", "size": 9, "level": "easy"])
    }

    /// INV-6: a pattern may hold black squares and white ones. Anything else in one, a letter above all, and
    /// the whole pattern goes no further.
    func test_aPatternWithALetterInIt_isNoPattern_INV6() throws {
        var lettered = Self.mask
        lettered[0] = "HONK#...."
        let tried = try read(SlopWait.self, wait(ask: ["tries": [["n": 1, "mask": lettered], ["n": 2, "mask": Self.mask]]]))
        XCTAssertEqual(tried.ask.tries.map(\.n), [2])
        let settled = try read(SlopWait.self, wait(ask: ["mask": lettered, "entries": 30]))
        XCTAssertNil(settled.ask.mask)
        XCTAssertNil(settled.ask.entries, "a count of clues belongs to a pattern")
        let wrongSize = try read(SlopWait.self, wait(ask: ["mask": Array(Self.mask.dropLast()), "entries": 30]))
        XCTAssertNil(wrongSize.ask.mask)
    }

    func test_aStateThisBuildHasNeverHeardOf_readsAsTheFirst_soAnOlderAppWaits_PROTOCOL14() throws {
        XCTAssertEqual(try read(SlopWait.self, wait(ask: ["state": "polishing"])).ask.state, .words)
        XCTAssertNil(try read(SlopWait.self, wait(ask: ["state": "failed", "why": "tired"])).ask.why)
    }

    /// INV-S11: what somebody typed may be private, and a printed error or log would tell it.
    func test_nothingThatHoldsTheWordsOrTheLinkPrintsThem_INVS11() throws {
        let room = try read(SlopWait.self, wait(ask: ["wordsPrivate": true]))
        let link = SlopLinkView(state: .waiting, host: "Mara", people: ["Mara"], words: "a pigeon's five year plan")
        let ask = AskSlopRequest(words: "a pigeon's five year plan", size: 9, level: .easy, keepsWords: true)
        var dumped = ""
        dump(room, to: &dumped)
        dump(link, to: &dumped)
        dump(ask, to: &dumped)
        let printed = "\(room) \(room.ask) \(link) \(ask) \(String(reflecting: room)) \(dumped)"
        XCTAssertFalse(printed.contains("pigeon"), printed)
        XCTAssertFalse(printed.contains("AbCdEf"), printed)
    }

    func test_askingSaysPrivateOnlyWhenItIs_PROTOCOL12e() throws {
        func sent(_ keeps: Bool) throws -> NSDictionary {
            let body = try JSONEncoder().encode(
                AskSlopRequest(words: "ham", size: 15, level: .hard, keepsWords: keeps))
            return try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? NSDictionary)
        }
        XCTAssertEqual(try sent(false), ["words": "ham", "size": 15, "level": "hard"])
        XCTAssertEqual(try sent(true), ["words": "ham", "size": 15, "level": "hard", "wordsPrivate": true])
    }

    func test_noSquare_isSentAsNull_PROTOCOL12e() throws {
        let body = try JSONEncoder().encode(SlopStartRequest(start: nil))
        XCTAssertEqual(String(decoding: body, as: UTF8.self), #"{"start":null}"#)
    }

    func test_whetherSomebodyCanAsk_PROTOCOL12e() throws {
        let full = try read(
            SlopAsking.self, ["can": false, "why": "dayFull", "nextAt": "2026-12-23T04:10:00.000Z", "left": 0])
        XCTAssertEqual(full, SlopAsking(can: false, why: "dayFull", nextAt: "2026-12-23T04:10:00.000Z", left: 0))
        let uncounted = try read(SlopAsking.self, ["can": true, "why": NSNull(), "nextAt": NSNull(), "left": NSNull()])
        XCTAssertEqual(uncounted, SlopAsking(can: true))
    }

    func test_whatALinkIs_andWhereItLeads_PROTOCOL12e() throws {
        let link = try read(
            SlopLinkView.self,
            ["state": "on", "host": NSNull(), "people": ["Mara", NSNull()], "title": "Coo d'État", "words": NSNull(), "wordsPrivate": true])
        XCTAssertEqual(link.people, ["Mara", nil])
        XCTAssertEqual(link.state, .on)
        XCTAssertEqual(try read(JoinedSlop.self, ["waitingRoomId": "w1"]), .waitingRoom("w1"))
        XCTAssertEqual(try read(JoinedSlop.self, ["gameId": "g1"]), .game("g1"))
    }

    func test_anErrorCarriesWhatItsCodeNames_PROTOCOL12e() throws {
        let running = try read(APIErrorEnvelope.self, ["error": "SLOP_RUNNING", "message": "m", "waitingRoomId": "w1"])
        XCTAssertEqual(running.code, .slopRunning)
        XCTAssertEqual(running.waitingRoomId, "w1")
        let over = try read(APIErrorEnvelope.self, ["error": "SLOP_OVER", "message": "m", "how": "solved", "puzzleId": "p1"])
        XCTAssertEqual([over.how, over.puzzleId], ["solved", "p1"])
    }
}
