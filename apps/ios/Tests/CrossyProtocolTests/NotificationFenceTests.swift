import Foundation
import XCTest

// What the app may not do with notifications (PROTOCOL.md section 12d, "Notifications"), read from its
// source: the app target has no tests of its own, and each of these would be found by a person first.

final class NotificationFenceTests: XCTestCase {
    private func appSources() throws -> [(name: String, text: String)] {
        let app = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()  // CrossyProtocolTests
            .deletingLastPathComponent()  // Tests
            .deletingLastPathComponent()  // apps/ios
            .appendingPathComponent("Crossy/Crossy", isDirectory: true)
        let files = FileManager.default.enumerator(at: app, includingPropertiesForKeys: nil)
        let swift = (files?.allObjects as? [URL] ?? []).filter { $0.pathExtension == "swift" }
        XCTAssertGreaterThan(swift.count, 10, "no app sources at \(app.path)")
        return try swift.map { ($0.lastPathComponent, try String(contentsOf: $0, encoding: .utf8)) }
    }

    /// The system's question comes only from a press on Turn on notifications: never at launch.
    func test_permissionIsAskedInOnePlace_andOnlyByAPress() throws {
        let sources = try appSources()
        let asks = sources.filter { $0.text.contains("requestAuthorization(") }
        XCTAssertEqual(asks.map(\.name), ["CrewNotifications.swift"])
        let text = try XCTUnwrap(asks.first).text
        XCTAssertEqual(text.components(separatedBy: "requestAuthorization(").count, 2)
        let ask = try XCTUnwrap(text.range(of: "requestAuthorization("))
        let owner = try XCTUnwrap(text.range(of: "func ask()"))
        XCTAssertLessThan(owner.lowerBound, ask.lowerBound)
        XCTAssertFalse(text[owner.upperBound..<ask.lowerBound].contains("func "))
        // Nothing in the file calls it, so neither launching nor signing in does.
        XCTAssertEqual(text.components(separatedBy: "ask()").count, 3, "one is prose")
        // The sheet's button and the crew page's. A third way in belongs behind a button too.
        let shell = try XCTUnwrap(sources.first { $0.name == "ArrivalRootView.swift" }).text
        XCTAssertEqual(shell.components(separatedBy: "notifications.ask()").count, 3)
    }

    func test_noNumberIsEverPutOnTheIcon() throws {
        for (name, text) in try appSources() {
            for word in ["setBadgeCount", "applicationIconBadgeNumber", ".alert, .badge", ".badge]"] {
                XCTAssertFalse(text.contains(word), "\(name): \(word)")
            }
        }
    }

    /// The session's refresh token is spent once. Two compositions in one process would sign a person out.
    func test_thereIsOneCompositionInTheProcess() throws {
        let sources = try appSources()
        let calls = sources.filter { $0.text.contains("ArrivalModel.resolve()") }
        XCTAssertEqual(calls.map(\.name), [])
        let real = sources.filter { $0.text.contains("AuthSession(\n") }
        XCTAssertEqual(real.map(\.name), ["ArrivalModel.swift"])
    }
}
