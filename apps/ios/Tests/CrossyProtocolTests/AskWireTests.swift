import Foundation
import XCTest

import CrossyProtocol

// Asking one person about one clue on the wire (PROTOCOL.md section 12h): the notice a room is told by,
// what the two reads answer, what the writes send, and what a phone takes from the notification. The
// vectors are vectors/asks' own; every rule past shape is the API's and the session's.

final class AskWireTests: XCTestCase {
    private static let vectors: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyProtocolTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/asks")

    private func json(_ file: String) throws -> Any {
        try JSONSerialization.jsonObject(with: Data(contentsOf: Self.vectors.appendingPathComponent(file)))
    }

    /// A file nobody here knows is a rule nobody here has read.
    func test_everyFileOfTheFamilyIsKnown_PROTOCOL12h() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: Self.vectors.path)
        XCTAssertEqual(
            Set(files),
            [
                "README.md", "who.json", "standing.json", "filled.json", "phone.json", "notification.json",
                "receive.json",
            ])
    }

    // MARK: - receive.json

    func test_receiveVectors_decodeExactlyOrAreMalformed_PROTOCOL12h() throws {
        let cases = try XCTUnwrap(json("receive.json") as? [[String: Any]])
        XCTAssertEqual(cases.count, 11)
        for item in cases {
            let name = try XCTUnwrap(item["name"] as? String)
            let frame = try JSONSerialization.data(withJSONObject: try XCTUnwrap(item["frame"]))
            let then = try XCTUnwrap(item["then"] as? [String: Any])
            if then["malformed"] as? Bool == true {
                XCTAssertThrowsError(try JSONDecoder().decode(ServerMessage.self, from: frame), name) { error in
                    XCTAssertNil(error as? WireDecodingError, "malformed, never an unknown type: \(name)")
                }
                continue
            }
            let decoded = try JSONDecoder().decode(ServerMessage.self, from: frame)
            guard case .asked = decoded else { return XCTFail("not an ask: \(name)") }
            XCTAssertNil(decoded.seq, name)
            let back = try JSONSerialization.jsonObject(with: JSONEncoder().encode(decoded)) as? NSDictionary
            XCTAssertEqual(back, then["notice"] as? NSDictionary, name)
        }
    }

    // MARK: - standing.json

    func test_A13_visitedVectors_everyCase() throws {
        let file = try XCTUnwrap(json("standing.json") as? [String: Any])
        let cases = try XCTUnwrap(file["visited"] as? [[String: Any]])
        XCTAssertEqual(cases.count, 5)
        for one in cases {
            let name = try XCTUnwrap(one["name"] as? String)
            let given = try XCTUnwrap(one["given"] as? [String: Any], name)
            let gone = ClueAsk.isGone(
                wasFilled: try XCTUnwrap(given["wasFilled"] as? Bool),
                askedAt: try XCTUnwrap(given["askedAt"] as? String),
                visited: try XCTUnwrap(given["visited"] as? String))
            XCTAssertEqual(gone, (one["then"] as? [String: Any])?["gone"] as? Bool, name)
        }
    }

    func test_A26_dismissedVectors_everyCase() throws {
        let file = try XCTUnwrap(json("standing.json") as? [String: Any])
        let cases = try XCTUnwrap(file["dismissed"] as? [[String: Any]])
        XCTAssertEqual(cases.count, 6)
        for one in cases {
            let name = try XCTUnwrap(one["name"] as? String)
            let given = try XCTUnwrap(one["given"] as? [String: Any], name)
            let ask = ClueAsk(
                clue: ClueName(number: 1, direction: .across), text: "",
                by: Asker(userId: "u1", name: nil, avatarUrl: nil, slot: nil),
                askedAt: try XCTUnwrap(given["askedAt"] as? String),
                wasFilled: try XCTUnwrap(given["wasFilled"] as? Bool))
            let gone = ask.isGone(dismissed: try XCTUnwrap(given["dismissed"] as? String))
            XCTAssertEqual(gone, (one["then"] as? [String: Any])?["gone"] as? Bool, name)
        }
    }

    // MARK: - notification.json

    func test_notificationVectors_read_everyCase_PROTOCOL12h() throws {
        let file = try XCTUnwrap(json("notification.json") as? [String: Any])
        let read = try XCTUnwrap(file["read"] as? [[String: Any]])
        XCTAssertEqual(read.count, 7)
        for one in read {
            let name = try XCTUnwrap(one["name"] as? String)
            let input = try XCTUnwrap(one["input"] as? [AnyHashable: Any], name)
            XCTAssertEqual(said(AskNotification(input)), one["then"] as? NSObject, name)
        }
    }

    /// Whatever is sent, this phone reads, under the category that carries the button.
    func test_everythingThatIsSentIsRead_A17() throws {
        let file = try XCTUnwrap(json("notification.json") as? [String: Any])
        let made = try XCTUnwrap(file["made"] as? [[String: Any]])
        XCTAssertFalse(made.isEmpty)
        for one in made {
            let then = try XCTUnwrap(one["then"] as? [String: Any])
            let payload = try XCTUnwrap(then["payload"] as? [AnyHashable: Any])
            XCTAssertNotNil(AskNotification(payload))
            let aps = try XCTUnwrap(payload["aps"] as? [String: Any])
            XCTAssertEqual(aps["category"] as? String, AskNotification.category)
        }
    }

    private func said(_ read: AskNotification?) -> NSObject {
        guard let read else { return NSNull() }
        return [
            "gameId": read.gameId,
            "clue": ["number": read.clue.number, "direction": read.clue.direction.rawValue] as [String: Any],
        ] as NSDictionary
    }

    /// The room's go when its person opens the room, or when nothing waits there any more.
    func test_whichNotificationsAreTakenAway_PROTOCOL12h() {
        let clue = ClueName(number: 1, direction: .across)
        let one = DeliveredNotification(
            request: "a", invitation: nil, ask: AskNotification(gameId: "g1", clue: clue))
        let two = DeliveredNotification(
            request: "b", invitation: nil, ask: AskNotification(gameId: "g2", clue: clue))
        let other = DeliveredNotification(request: "c", invitation: nil)
        XCTAssertEqual(DeliveredNotification.asks([one, two, other], in: "g1"), ["a"])
        XCTAssertEqual(DeliveredNotification.asks([one, two, other], notIn: ["g1"]), ["b"])
        XCTAssertEqual(DeliveredNotification.answered([one, two, other], waiting: []), [])
    }

    // MARK: - The reads

    private func room(_ change: (inout [String: Any]) -> Void = { _ in }) -> [String: Any] {
        var room: [String: Any] = [
            "gameId": "g1", "name": NSNull(), "title": "Tuesday Mini", "rows": 3, "cols": 3,
            "mask": ["..#", "...", "#.."], "inRoom": false, "muted": true,
            "asks": [ask(36), ask(6, by: "u2", name: nil, slot: nil)],
        ]
        change(&room)
        return room
    }

    private func ask(
        _ number: Any, by: String = "u1", name: String? = "Greg Olsen", slot: Int? = 4
    ) -> [String: Any] {
        [
            "clue": ["number": number, "direction": "down", "text": "Sharp turn"] as [String: Any],
            "by": [
                "userId": by, "name": name as Any? ?? NSNull(), "avatarUrl": NSNull(),
                "slot": slot as Any? ?? NSNull(),
            ] as [String: Any],
            "askedAt": "2026-12-27T20:00:00.000Z",
        ]
    }

    private func asks(_ rooms: [[String: Any]]) throws -> Asks {
        try JSONDecoder().decode(Asks.self, from: JSONSerialization.data(withJSONObject: ["rooms": rooms]))
    }

    func test_everythingThatWaits_decodes_PROTOCOL12h() throws {
        let one = try XCTUnwrap(asks([room()]).rooms.first)
        XCTAssertEqual(one.face.title, "Tuesday Mini")
        XCTAssertEqual(one.face.mask, ["..#", "...", "#.."])
        XCTAssertNil(one.name)
        XCTAssertFalse(one.inRoom)
        XCTAssertTrue(one.muted)
        XCTAssertEqual(one.asks.map(\.clue.number), [36, 6])
        XCTAssertEqual(one.asks[0].text, "Sharp turn")
        XCTAssertEqual(
            one.asks[0].by, Asker(userId: "u1", name: "Greg Olsen", avatarUrl: nil, slot: 4))
        XCTAssertNil(one.asks[1].by.slot)
        XCTAssertFalse(one.asks[0].wasFilled, "a server from before does not say")
    }

    /// A row that does not read is dropped alone (section 14).
    func test_aRowThatDoesNotRead_isDroppedAlone_INV6_PROTOCOL14() throws {
        let read = try asks([
            room { $0["mask"] = ["CA#", "...", "#.."] },
            room { $0["gameId"] = "g2"; $0["asks"] = [self.ask("36"), self.ask(6)] },
        ])
        XCTAssertEqual(read.rooms.map(\.face.gameId), ["g2"], "a mask with a letter in it is no mask")
        XCTAssertEqual(read.rooms[0].asks.map(\.clue.number), [6])
    }

    /// A colour outside the twelve is no colour, and never costs the ask.
    func test_aSlotThatIsNone_isNoSlot_PROTOCOL12h() throws {
        let read = try asks([room { $0["asks"] = [self.ask(6, slot: 12)] }])
        XCTAssertNil(read.rooms[0].asks[0].by.slot)
    }

    func test_aClueThatWasFilledIn_saysSo_PROTOCOL12h() throws {
        var filled = ask(6)
        filled["wasFilled"] = true
        let read = try asks([room { $0["asks"] = [filled] }])
        XCTAssertEqual(read.rooms[0].asks.map(\.wasFilled), [true])
    }

    func test_oneRoomsAsks_decode_PROTOCOL12h() throws {
        let body: [String: Any] = ["muted": false, "asks": [ask(36)]]
        let read = try JSONDecoder().decode(
            RoomAsks.self, from: JSONSerialization.data(withJSONObject: body))
        XCTAssertFalse(read.muted)
        XCTAssertEqual(read.asks.map(\.clue), [ClueName(number: 36, direction: .down)])
    }

    // MARK: - The writes

    func test_whatIsSent_isAPersonAndAClue_PROTOCOL12h() throws {
        func sent(_ body: some Encodable) throws -> NSDictionary? {
            try JSONSerialization.jsonObject(with: JSONEncoder().encode(body)) as? NSDictionary
        }
        XCTAssertEqual(
            try sent(AskRequest(userId: "u2", clue: ClueName(number: 36, direction: .down))),
            ["userId": "u2", "clue": ["number": 36, "direction": "down"] as [String: Any]])
        XCTAssertEqual(
            try sent(AskRequest(userId: "u2", clue: ClueName(number: 36, direction: .down), filled: true)),
            ["userId": "u2", "clue": ["number": 36, "direction": "down"] as [String: Any], "filled": true])
        XCTAssertEqual(
            try sent(
                EndAsksRequest(
                    clue: ClueName(number: 36, direction: .down), askedAt: "2026-12-27T20:00:00.000Z")),
            ["clue": ["number": 36, "direction": "down"] as [String: Any], "askedAt": "2026-12-27T20:00:00.000Z"])
        XCTAssertEqual(try sent(MuteAsksRequest(muted: true)), ["notifications": "muted"])
        XCTAssertEqual(try sent(MuteAsksRequest(muted: false)), ["notifications": "on"])
    }
}
