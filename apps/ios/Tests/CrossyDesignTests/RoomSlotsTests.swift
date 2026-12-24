import Foundation
import XCTest

@testable import CrossyDesign

/// The colours a room gives (vectors/identity/room-colors.json), but for the cases with colours given first,
/// which are a crew's and the server's to apply.
final class RoomSlotsTests: XCTestCase {
    private struct File: Decodable {
        let assignRoomColors: [Case]
    }
    private struct Case: Decodable {
        struct Member: Decodable {
            let userId: String
            let joinedAt: String
        }
        struct Given: Decodable {
            let members: [Member]
            let slots: [String: Int]?
        }
        struct Then: Decodable {
            struct Assigned: Decodable {
                let userId: String
                let slot: Int
            }
            let assigned: [Assigned]
        }
        let name: String
        let given: Given
        let then: Then
    }

    func test_everybodyGetsTheColourTheServerWillGiveThem_D28() throws {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("vectors/identity/room-colors.json")
        let cases = try JSONDecoder().decode(File.self, from: Data(contentsOf: file)).assignRoomColors
            .filter { $0.given.slots?.isEmpty ?? true }
        XCTAssertGreaterThan(cases.count, 4)
        for one in cases {
            let order = one.given.members.sorted { ($0.joinedAt, $0.userId) < ($1.joinedAt, $1.userId) }
            let slots = RoomSlots.assign(inOrder: order.map(\.userId))
            let then = Dictionary(uniqueKeysWithValues: one.then.assigned.map { ($0.userId, $0.slot) })
            XCTAssertEqual(slots, then, one.name)
        }
    }
}
