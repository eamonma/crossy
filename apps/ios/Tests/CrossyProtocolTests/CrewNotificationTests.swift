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
        XCTAssertEqual(Set(file.keys), ["purpose", "made", "read"])
        return try XCTUnwrap(file[list] as? [[String: Any]])
    }

    private func json(_ read: CrewNotification?) -> NSObject {
        guard let read else { return NSNull() }
        var gameId: Any = NSNull()
        if case .puzzle(let id) = read.kind { gameId = id }
        let kind = read.kind == .crew ? "crew" : "puzzle"
        return ["id": read.id, "kind": kind, "crewId": read.crewId, "gameId": gameId]
            as NSDictionary
    }

    // MARK: - What a phone takes from one that arrives

    func test_notificationVectors_read_everyCase_PROTOCOL12d() throws {
        let read = try cases("read")
        XCTAssertEqual(read.count, 8)
        for one in read {
            let name = try XCTUnwrap(one["name"] as? String)
            let input = try XCTUnwrap(one["input"] as? [AnyHashable: Any], name)
            // This app does not read a puzzle being made yet, so to it there is nothing to answer.
            if name == "a puzzle being made" {
                XCTAssertNil(CrewNotification(input), name)
                continue
            }
            XCTAssertEqual(json(CrewNotification(input)), one["then"] as? NSObject, name)
        }
    }

    /// The two halves of the file agree: whatever is sent, this phone reads.
    func test_notificationVectors_everythingThatIsSentIsRead_andHasThisAppsButtons() throws {
        let made = try cases("made")
        XCTAssertEqual(made.count, 5)
        // The two for a puzzle being made have a category of their own, which this app does not know yet.
        let known = made.filter { ($0["given"] as? [String: Any])?["kind"] as? String != "wait" }
        XCTAssertEqual(known.count, 3)
        for one in known {
            let name = try XCTUnwrap(one["name"] as? String)
            let given = try XCTUnwrap(one["given"] as? [String: Any], name)
            let then = try XCTUnwrap(one["then"] as? [String: Any], name)
            let payload = try XCTUnwrap(then["payload"] as? [AnyHashable: Any], name)
            let read = try XCTUnwrap(CrewNotification(payload), name)
            XCTAssertEqual(read.id, given["invitationId"] as? String)
            XCTAssertEqual(read.crewId, given["crewId"] as? String)
            let aps = payload["aps"] as? [String: Any]
            XCTAssertEqual(aps?["category"] as? String, CrewNotification.category)
        }
    }

    // MARK: - What a press does

    private let puzzle = CrewNotification(id: "i-1", kind: .puzzle(gameId: "g-1"), crewId: "c-1")
    private let crew = CrewNotification(id: "i-2", kind: .crew, crewId: "c-1")

    func test_pressingAPuzzleJoinsIt_andPressingACrewOpensTheInvitation_PROTOCOL12d() {
        XCTAssertEqual(puzzle.answer(to: .notification), .join("i-1"))
        XCTAssertEqual(crew.answer(to: .notification), .open("i-2"))
    }

    func test_theButtonsAnswerEither_PROTOCOL12d() {
        for one in [puzzle, crew] {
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
