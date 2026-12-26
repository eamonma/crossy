import CrossyProtocol
import Foundation
import XCTest

// An invitation as a notification on this phone (PROTOCOL.md section 12d, "Notifications").

final class CrewNotificationTests: XCTestCase {
    private static let vector = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyProtocolTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/crews/notification.json")

    private func cases(_ list: String) throws -> [[String: Any]] {
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: Self.vector))
        let file = try XCTUnwrap(json as? [String: Any])
        XCTAssertEqual(Set(file.keys), ["purpose", "made", "read", "madeAndroid", "readAndroid"])
        return try XCTUnwrap(file[list] as? [[String: Any]])
    }

    private func json(_ read: CrewNotification?) -> NSObject {
        guard let read else { return NSNull() }
        var out: [String: Any] = ["id": read.id, "crewId": read.crewId, "gameId": NSNull()]
        switch read.kind {
        case .puzzle(let gameId): (out["kind"], out["gameId"]) = ("puzzle", gameId)
        case .wait(let waitingRoomId): (out["kind"], out["waitingRoomId"]) = ("wait", waitingRoomId)
        case .crew: out["kind"] = "crew"
        }
        return out as NSDictionary
    }

    // MARK: - What a phone takes from one that arrives

    func test_notificationVectors_read_everyCase_PROTOCOL12d() throws {
        let read = try cases("read")
        XCTAssertEqual(read.count, 8)
        for one in read {
            let name = try XCTUnwrap(one["name"] as? String)
            let input = try XCTUnwrap(one["input"] as? [AnyHashable: Any], name)
            XCTAssertEqual(json(CrewNotification(input)), one["then"] as? NSObject, name)
        }
    }

    /// The two halves of the file agree: whatever is sent, this phone reads.
    func test_notificationVectors_everythingThatIsSentIsRead_andHasThisAppsButtons() throws {
        let made = try cases("made")
        XCTAssertEqual(made.count, 5)
        for one in made {
            let name = try XCTUnwrap(one["name"] as? String)
            let given = try XCTUnwrap(one["given"] as? [String: Any], name)
            let then = try XCTUnwrap(one["then"] as? [String: Any], name)
            let payload = try XCTUnwrap(then["payload"] as? [AnyHashable: Any], name)
            let read = try XCTUnwrap(CrewNotification(payload), name)
            XCTAssertEqual(read.id, given["invitationId"] as? String)
            XCTAssertEqual(read.crewId, given["crewId"] as? String)
            let aps = payload["aps"] as? [String: Any]
            let category = try XCTUnwrap(aps?["category"] as? String, name)
            XCTAssertEqual(category, read.category, name)
            XCTAssertTrue(CrewNotification.categories.contains(category), name)
        }
    }

    // MARK: - What a press does

    private let puzzle = CrewNotification(id: "i-1", kind: .puzzle(gameId: "g-1"), crewId: "c-1")
    private let crew = CrewNotification(id: "i-2", kind: .crew, crewId: "c-1")
    private let wait = CrewNotification(id: "i-3", kind: .wait(waitingRoomId: "w-1"), crewId: "c-1")

    func test_pressingAPuzzleJoinsIt_andPressingACrewOpensTheInvitation_PROTOCOL12d() {
        XCTAssertEqual(puzzle.answer(to: .notification), .join("i-1"))
        XCTAssertEqual(crew.answer(to: .notification), .open("i-2"))
    }

    func test_pressingAPuzzleBeingMade_joinsTheWait_PROTOCOL12d() {
        XCTAssertEqual(wait.answer(to: .notification), .join("i-3"))
        XCTAssertNil(wait.answer(to: .dismissal))
    }

    func test_theButtonsAnswerEither_PROTOCOL12d() {
        for one in [puzzle, crew, wait] {
            XCTAssertEqual(one.answer(to: .join), .join(one.id))
            XCTAssertEqual(one.answer(to: .notNow), .notNow(one.id))
        }
    }

    func test_swipingOneAwayIsNotAnAnswer_PROTOCOL12d() {
        XCTAssertNil(puzzle.answer(to: .dismissal))
        XCTAssertNil(crew.answer(to: .dismissal))
    }

    // MARK: - Which go when the app comes to the front

    private func delivered(_ request: String, _ id: String) -> DeliveredNotification {
        DeliveredNotification(
            request: request,
            invitation: CrewNotification(id: id, kind: .crew, crewId: "c-1"))
    }

    func test_theOnesThatNoLongerWaitGo_andNothingElseDoes_PROTOCOL12d() {
        let shown = [
            delivered("r-1", "i-1"), delivered("r-2", "i-2"), delivered("r-3", "i-1"),
            // Somebody else's of this app's: a room that was solved, say.
            DeliveredNotification(request: "r-4", invitation: nil),
        ]
        XCTAssertEqual(DeliveredNotification.answered(shown, waiting: ["i-1", "i-9"]), ["r-2"])
        XCTAssertEqual(DeliveredNotification.answered(shown, waiting: []), ["r-1", "r-2", "r-3"])
        XCTAssertEqual(DeliveredNotification.answered([], waiting: ["i-1"]), [])
    }
}
