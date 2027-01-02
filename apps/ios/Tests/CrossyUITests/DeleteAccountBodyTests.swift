// The dialog before an account is deleted, against the table every client reads (vectors/settings/deleteAccount.json).

import CrossyCopy
import XCTest

@testable import CrossyUI

final class DeleteAccountBodyTests: XCTestCase {
    private static let table = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/settings/deleteAccount.json")

    private struct Table: Decodable {
        struct Case: Decodable {
            let features: [String]?
            let says: [String]
        }
        let cases: [Case]
    }

    func testEveryMixOfFeaturesIsToldOfWhatItHas_andEverythingBeforeTheAnswer() throws {
        typealias Words = Copy.settings.account.deleteConfirm
        let parts = [
            "identity": Words.identity, "studio": Words.studio, "slop": Words.slop, "games": Words.games,
            "crews": Words.crews, "rest": Words.rest,
        ]
        let cases = try JSONDecoder().decode(Table.self, from: Data(contentsOf: Self.table)).cases
        XCTAssertFalse(cases.isEmpty)
        for one in cases {
            XCTAssertEqual(
                DeleteAccountBody.says(to: one.features),
                try one.says.map { try XCTUnwrap(parts[$0]) }.joined(separator: " "), "\(one.features ?? ["unknown"])")
        }
    }
}
